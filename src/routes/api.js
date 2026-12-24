import { accessRoutes } from "../access.js";
import { transactionalRoutes } from "../http-transactions.js";
import { randomUUID, randomBytes } from "node:crypto";
import { Worker } from "node:worker_threads";
import { ApiError, ensure } from "../errors.js";
import * as v from "../validation.js";
import {
  email,
  hashPassword,
  checkPassword,
  tokenHash,
  sessionCookie,
  authenticate,
} from "../auth.js";
import { parsePromobDocument } from "../xml.js";
import { ensureCatalog, needsCatalogPreparation } from "../services/catalog.js";
import {
  presentPlan,
  snapshotProject,
  snapshotPieces,
} from "../services/reports.js";
import { buildReport } from "../../public/report.js";
import { materialKey, importOrientation } from "../../public/domain.js";
import { renderPlanPdf } from "../services/pdf.js";
import { renderLabelsPdf } from "../services/labels.js";
import { parseTitanium, compareTitanium } from "../services/titanium.js";
import { buildCutSequence, sequenceCsv } from "../services/cut-sequence.js";
import { buildJobPackage } from "../services/job-package.js";
import { validatePlan, analyzeMaterials } from "../engine.js";

// Repete a conferência a partir da árvore antes de persistir, inclusive após cancelamento.
function auditGeometry(plan,lines){
  const seq=buildCutSequence({...plan,pecasSnapshot:lines});
  const count=seq.boards.reduce((n,b)=>n+b.unidades.length,0);
  ensure(seq.geometriaValidada && count===lines.reduce((n,p)=>n+p.quantidade,0),
    "Divergência na segunda conferência de peças e cortes.",409);
  plan.conferencia={geometria:true,unidades:count,chapas:seq.boards.length,
    avisos:[...new Set(seq.pendencias.map(p=>p.codigo))]};
}
export function registerApi(app, store, { secureCookie, appOrigin, providers, registrationToken = "", installationCompanyId = "", installationName = "Pontual" }) {
  app = transactionalRoutes(app, store);
  async function loginSession(res, userId, remember = false) {
    if (installationCompanyId) {
      const person = await store.accounts.findById(userId);
      ensure(person?.company_id === installationCompanyId, "E-mail ou senha incorretos.", 401);
    }
    const seconds = remember === true ? 30 * 86400 : 28800;
    const token = randomBytes(32).toString("hex");
    (await store.accounts.clearExpired(Date.now()));
    (await store.accounts.addSession(tokenHash(token), userId, Date.now() + seconds * 1000));
    res.append("Set-Cookie", sessionCookie(token, secureCookie, seconds));
    return token;
  }
  const access = accessRoutes(app, store, {secureCookie, appOrigin, providers, loginSession, registrationRestricted: !installationCompanyId && Boolean(registrationToken), installationCompanyId, installationName});
  app.post("/api/auth/register", async (req, res) => {
    ensure(!installationCompanyId, `O acesso à ${installationName} é cadastrado pelo administrador na tela Equipe.`, 403);
    ensure(!registrationToken || req.body.convite === registrationToken, "Informe o código de convite da instalação.", 403);
    v.accessFields(req.body, ["nome", "empresa", "email", "senha", "confirmar", "telefone", "termos"], true);
    const body = v.object(req.body),
      address = email(body.email),
      name = v.text(body.nome, "Nome"),
      companyName = v.text(body.empresa, "Empresa");
    ensure(!(await store.accounts.findByEmail(address)), "E-mail já cadastrado.", 409);
    const phone = (body.telefone ?? "").replace(/[^0-9]/g, "");
    const password = await hashPassword(body.senha),
      company = randomUUID(),
      userId = randomUUID();
    (await store.transaction(async () => {
      ensure(
        !(await store.accounts.findByEmail(address)),
        "E-mail já cadastrado.",
        409,
      );
      (await store.accounts.createCompany(company, companyName));
      (await store.accounts.createUser(
        userId,
        company,
        name,
        address,
        password,
        "admin",
      ));
      (await access.link(req, userId, address));
      (await store.db.prepare("INSERT INTO onboarding VALUES (?,?,?,?)").run(company, phone || null, body.termos === true ? "piloto-1" : null, body.termos === true ? new Date().toISOString() : null));
      (await store.create(company, "machine", {
        nome: "SCM Titanium — conferir parâmetros",
        serra: 5,
        corteMaximo: 2800,
        fases: 6,
        minimoRetalhoLargura: 200,
        minimoRetalhoComprimento: 400,
      }));
    }));
    (await loginSession(res, userId));
    res.status(201).json({ mensagem: "Empresa criada." });
  });
  app.post("/api/auth/login", async (req, res) => {
    v.accessFields(req.body, ["email", "senha"]);
    const body = v.object(req.body),
      address = email(body.email);
    const user = (await store.accounts.findByEmail(address));
    ensure(
      user && (await checkPassword(body.senha, user.password)),
      "E-mail ou senha incorretos.",
      401,
    );
    await store.transaction(async () => {
      ensure((await store.accounts.getPassword(user.id)) === user.password, "Senha alterada. Entre novamente.", 401);
      await access.link(req, user.id, address);
      await loginSession(res, user.id, body.lembrar);
    });
    res.json({ mensagem: "Sessão iniciada." });
  });
  app.use("/api", async (req, res, next) => {
    const auth = (await authenticate(store, req, installationCompanyId));
    req.user = auth.user;
    req.sessionToken = auth.token;
    next();
  });
  // Um acesso autenticado, uma leitura de registros e RLS preservada no PostgreSQL.
  app.get("/api/workspace", async (req,res) => {
    const projectId = req.query.projeto === undefined ? undefined : v.text(req.query.projeto,"Projeto");
    const groups = await store.listGroups(req.user.company_id,
      projectId === undefined ? ["project","material","scrap","machine"] : ["project","piece","plan","material","scrap","machine"], projectId);
    const data = {user:req.user,projects:groups.project,materials:groups.material,scraps:groups.scrap,machine:groups.machine[0]};
    if (projectId !== undefined) {
      ensure(groups.project[0],"Registro não encontrado.",404);
      data.project = groups.project[0];
      data.pieces = groups.piece;
      data.plans = groups.plan.map(p => presentPlan(p,data.project,data.pieces,req.user.company));
      data.prepareCatalog = needsCatalogPreparation(data.pieces,data.materials,data.machine,data.plans.some(p=>p.retalhosRegistrados));
    }
    res.json({dados:data});
  });
  app.get("/api/auth/me", (req, res) => res.json({ dados: req.user }));
  app.post("/api/auth/logout", async (req, res) => {
    (await store.accounts.removeSession(tokenHash(req.sessionToken)));
    res.set("Set-Cookie", sessionCookie("", secureCookie)).status(204).end();
  });
  function edit(req, res, next) {
    ensure(
      ["admin", "planejador"].includes(req.user.role),
      "Seu perfil permite apenas consulta.",
      403,
    );
    next();
  }
  function admin(req, res, next) {
    ensure(
      req.user.role === "admin",
      "Apenas o administrador pode executar esta ação.",
      403,
    );
    next();
  }
  const company = (req) => req.user.company_id;
  async function project(req) {
    return (await store.get(company(req), "project", req.params.id));
  }
  async function lines(req) {
    return (await store.list(company(req), "piece", req.params.id));
  }
  async function writable(req) {
    (await project(req));
    ensure(
      !(await (await store
        .list(company(req), "plan", req.params.id))
        .some((p) => p.retalhosRegistrados)),
      "Produção já confirmada. Crie outro projeto para novas peças.",
      409,
    );
  }
  async function plan(req) {
    (await project(req));
    const result = (await store.get(company(req), "plan", req.params.planId));
    ensure(
      result.projetoId === req.params.id,
      "Plano não encontrado neste projeto.",
      404,
    );
    return result;
  }
  async function assertCurrent(req, record) {
    ensure(
      record.projectVersion === (await project(req)).versao,
      "As peças do projeto mudaram. Gere um novo plano.",
      409,
    );
  }
  app.post("/api/projetos/:id/titanium/analisar", edit, async (req, res) => {
    const current = (await project(req)), body = v.object(req.body);
    const reference = compareTitanium(
      parseTitanium(body.xml, body.unidadeEtiqueta ?? "cm"), (await lines(req)),
      {perfilCadastros: (await store.list(company(req), "machine"))[0]?.perfilCadastros || "literal"},
    );
    // Conferência transitória: não importa comandos nem modifica o projeto.
    res.json({ dados: { ...reference, projectVersion: current.versao } });
  });
  app.get("/api/projetos", async (req, res) =>
    res.json({ dados: (await store.list(company(req), "project")) }),
  );
  app.post("/api/projetos", edit, async (req, res) =>
    res.status(201).json({
      dados: (await store.create(company(req), "project", v.project(req.body))),
    }),
  );
  app.get("/api/projetos/:id", async (req, res) => res.json({ dados: (await project(req)) }));
  app.put("/api/projetos/:id", edit, async (req, res) => {
    (await writable(req));
    res.json({
      dados: (await store.transaction(async () => {
        const result = (await store.update(
          company(req),
          "project",
          req.params.id,
          { ...(await project(req)), ...v.project(req.body) },
          req.body.versao,
        ));
        for (const record of (await store.list(company(req), "plan", req.params.id)))
          if (record.status === "aprovado" && !record.retalhosRegistrados) {
            (await releaseScraps(company(req), record));
            (await store.update(
              company(req),
              "plan",
              record.id,
              { ...record, status: "revisao" },
              record.versao,
            ));
          }
        return result;
      })),
    });
  });
  async function releaseScraps(companyId, record) {
    for (const scrap of (await store.list(companyId, "scrap")))
      if (scrap.reservadoPor === record.id && scrap.status === "reservado")
        (await store.update(
          companyId,
          "scrap",
          scrap.id,
          { ...scrap, status: "disponivel", reservadoPor: null },
          scrap.versao,
        ));
  }
  async function invalidateProject(req) {
    for (const record of (await store.list(company(req), "plan", req.params.id)))
      if (record.status === "aprovado" && !record.retalhosRegistrados) {
        (await releaseScraps(company(req), record));
        (await store.update(
          company(req),
          "plan",
          record.id,
          { ...record, status: "revisao" },
          record.versao,
        ));
      }
    return (await store.touchProject(company(req), req.params.id));
  }
  app.delete("/api/projetos/:id", edit, async (req, res) => {
    (await project(req));
    (await store.transaction(async () => {
      for (const record of (await store.list(company(req), "plan", req.params.id)))
        (await releaseScraps(company(req), record));
      (await store.remove(
        company(req),
        "project",
        req.params.id,
        Number(req.query.versao),
      ));
    }));
    res.status(204).end();
  });
  app.get("/api/projetos/:id/pecas", async (req, res) => {
    (await project(req));
    res.json({ dados: (await lines(req)) });
  });
  app.post("/api/projetos/:id/pecas", edit, async (req, res) => {
    (await writable(req));
    const input = v.piece(req.body);
    const result = (await store.transaction(async () => {
      const current = (await lines(req));
      ensure(
        current.reduce((n, p) => n + p.quantidade, 0) + input.quantidade <= 500,
        "Projeto excede 500 unidades.",
      );
      const piece = (await store.create(
        company(req),
        "piece",
        { ...input, projetoId: req.params.id },
        req.params.id,
      ));
      (await ensureCatalog(store, company(req), (await lines(req))));
      (await invalidateProject(req));
      return piece;
    }));
    res.status(201).json({ dados: result });
  });
  app.put("/api/projetos/:id/pecas/:pieceId", edit, async (req, res) => {
    (await writable(req));
    const existing = (await store.get(company(req), "piece", req.params.pieceId));
    ensure(
      existing.projetoId === req.params.id,
      "Peça não encontrada neste projeto.",
      404,
    );
    const input = v.piece(req.body);
    const result = (await store.transaction(async () => {
      ensure(
        (await lines(req))
          .filter((p) => p.id !== existing.id)
          .reduce((n, p) => n + p.quantidade, 0) +
          input.quantidade <=
          500,
        "Projeto excede 500 unidades.",
      );
      const piece = (await store.update(
        company(req),
        "piece",
        existing.id,
        { ...input, projetoId: req.params.id },
        req.body.versao,
      ));
      (await ensureCatalog(store, company(req), (await lines(req))));
      (await invalidateProject(req));
      return piece;
    }));
    res.json({ dados: result });
  });
  app.delete("/api/projetos/:id/pecas/:pieceId", edit, async (req, res) => {
    (await writable(req));
    const existing = (await store.get(company(req), "piece", req.params.pieceId));
    ensure(
      existing.projetoId === req.params.id,
      "Peça não encontrada neste projeto.",
      404,
    );
    (await store.transaction(async () => {
      (await store.remove(
        company(req),
        "piece",
        existing.id,
        Number(req.query.versao),
      ));
      (await invalidateProject(req));
    }));
    res.status(204).end();
  });
  app.post("/api/projetos/:id/importar", edit, async (req, res) => {
    (await writable(req));
    const current = (await project(req));
    ensure(
      current.versao === req.body.versao,
      "O projeto mudou. Recarregue.",
      409,
    );
    const { pieces: parsed, metadata } = parsePromobDocument(req.body.xml);
    let catalog;
    ensure(
      (await lines(req)).length === 0 || req.body.substituir === true,
      "O projeto já tem peças. Confirme a substituição.",
      409,
    );
    (await store.transaction(async () => {
      await store.removeProjectPieces(company(req),req.params.id);
      catalog = (await ensureCatalog(store, company(req), parsed));
      const profile = (await store.list(company(req), "machine"))[0]?.perfilCadastros;
      await store.createMany(company(req), "piece", parsed.map(p => ({
        ...p,
        ...importOrientation(p, catalog.mapping.get(materialKey(p)), profile),
        projetoId: req.params.id,
      })), req.params.id);
      const updated = (await invalidateProject(req));
      (await store.update(
        company(req),
        "project",
        updated.id,
        {
          ...updated,
          cliente: updated.cliente || metadata.cliente,
          pedido: updated.pedido || metadata.pedido,
          origemXml: metadata,
        },
        updated.versao,
      ));
    }));
    res.json({
      chapasCriadas: catalog.created,
      chapasReutilizadas: catalog.reused,
      linhas: parsed.length,
      unidades: parsed.reduce((n, p) => n + p.quantidade, 0),
      aviso:
        "Chapas cadastradas automaticamente. A posição exigida segue a convenção XML da empresa. Confira a orientação das peças antes de produzir.",
    });
  });
  app.post("/api/projetos/:id/preparar-chapas", edit, async (req, res) => {
    const current = (await project(req)),
      pieces = (await lines(req));
    const result = (await store.transaction(async () => {
      const catalog = (await ensureCatalog(store, company(req), pieces));
      let atualizadas = 0;
      const produced = (await (await store
        .list(company(req), "plan", req.params.id))
        .some((p) => p.retalhosRegistrados));
      if (!produced) {
        const profile = (await store.list(company(req), "machine"))[0]?.perfilCadastros;
        for (const p of pieces) {
          if (p.giroOrigem === "manual") continue;
          const fixedFlag = (profile === "pontual" || p.giroOrigem==="xml") && ["Y", "N"].includes(String(p.orientacaoXml || "").trim().toUpperCase());
          const legacyWhite = p.giroOrigem === undefined && p.orientacaoXml && !p.giroPermitido && catalog.mapping.get(materialKey(p))?.giroPadrao === true;
          if (!fixedFlag && !legacyWhite) continue;
          const orientation = importOrientation(p, catalog.mapping.get(materialKey(p)), profile);
          if ((p.rotacaoFixa ?? 0) === orientation.rotacaoFixa && p.giroPermitido === orientation.giroPermitido && p.giroOrigem === orientation.giroOrigem) continue;
          (await store.update(company(req), "piece", p.id, {...p, ...orientation}, p.versao));
          atualizadas++;
        }
      }
      if (atualizadas) (await invalidateProject(req));
      return {
        dados: catalog.materials,
        criadas: catalog.created,
        reutilizadas: catalog.reused,
        pecasAtualizadas: atualizadas,
      };
    }));
    res.json(result);
  });
  const resources = [
    ["materiais", "material", v.material],
    ["retalhos", "scrap", v.scrap],
  ];
  for (const [path, kind, validate] of resources) {
    app.get(`/api/${path}`, async (req, res) =>
      res.json({ dados: (await store.list(company(req), kind)) }),
    );
    app.post(`/api/${path}`, edit, async (req, res) =>
      res
        .status(201)
        .json({ dados: (await store.create(company(req), kind, validate(req.body))) }),
    );
    app.put(`/api/${path}/:resourceId`, edit, async (req, res) => {
      const old = (await store.get(company(req), kind, req.params.resourceId));
      ensure(
        kind !== "scrap" || old.status === "disponivel",
        "Retalho reservado ou utilizado. Libere o plano antes.",
        409,
      );
      const next={...old,...validate({...old,...req.body})};
      if(kind==="material"){
        const all=await store.list(company(req),kind);
        const linked=all.filter(m=>m.referenciaPrecoId===old.id);
        const ref=req.body.referenciaPrecoId??old.referenciaPrecoId;
        if(linked.length){
          ensure(!ref && materialKey(old)===materialKey(next) &&
            old.comprimento===next.comprimento && old.largura===next.largura,
            "Esta referência fornece preços a outros cadastros. Desvincule-os antes de mudar o material ou formato.",409);
          for(const m of linked)if(m.custo!==next.custo)
            await store.update(company(req),kind,m.id,{...m,custo:next.custo},m.versao);
        }
        if(ref){
          const source=all.find(m=>m.id===ref);
          ensure(source && source.id!==old.id && !source.referenciaPrecoId && source.classificacao &&
            !next.classificacao && source.material===next.material && source.espessura===next.espessura,
            "Escolha uma referência de mesmo material e espessura.",409);
          ensure(next.custo===source.custo,"O preço de referência mudou. Atualize a página.",409);
          next.referenciaPrecoId=source.id;
        }else delete next.referenciaPrecoId;
      }
      res.json({dados:await store.update(company(req),kind,old.id,next,req.body.versao)});
    });
    app.delete(`/api/${path}/:resourceId`, edit, async (req, res) => {
      const old = (await store.get(company(req), kind, req.params.resourceId));
      ensure(
        kind !== "scrap" || old.status === "disponivel",
        "Retalho reservado ou utilizado.",
        409,
      );
      if(kind==="material")ensure(!(await store.list(company(req),kind)).some(m=>m.referenciaPrecoId===old.id),
        "Esta chapa fornece preços a outros cadastros. Desvincule-os antes de excluir.",409);
      (await store.remove(company(req), kind, old.id, Number(req.query.versao)));
      res.status(204).end();
    });
  }
  app.get("/api/maquina", async (req, res) =>
    res.json({ dados: (await store.list(company(req), "machine"))[0] }),
  );
  app.put("/api/maquina", admin, async (req, res) => {
    const old = (await store.list(company(req), "machine"))[0];
    res.json({
      dados: (await store.update(
        company(req),
        "machine",
        old.id,
        v.machine({...old, ...req.body, perfilCadastros: req.body.perfilCadastros ?? old.perfilCadastros ?? "literal"}),
        req.body.versao,
      )),
    });
  });
  app.get("/api/equipe", admin, async (req, res) =>
    res.json({ dados: (await store.accounts.listUsers(company(req))) }),
  );
  app.post("/api/equipe", admin, async (req, res) => {
    const body = v.object(req.body),
      address = email(body.email);
    ensure(
      ["admin", "planejador", "operador"].includes(body.perfil),
      "Perfil inválido.",
    );
    const password = await hashPassword(body.senha);
    const name = v.text(body.nome, "Nome");
    ensure(!(await store.accounts.findByEmail(address)), "E-mail já cadastrado.", 409);
    (await store.accounts.createUser(
      randomUUID(),
      company(req),
      name,
      address,
      password,
      body.perfil,
    ));
    res.status(201).json({
      mensagem: "Usuário cadastrado. Entregue a senha diretamente a ele.",
    });
  });
  app.post("/api/equipe/:id/recuperar", admin, async (req,res) => {
    const person = (await (await store.accounts.listUsers(company(req))).find(u => u.id === req.params.id && u.role !== "admin"));
    ensure(person, "Colaborador não encontrado.", 404);
    res.json({caminho:(await access.recoveryLink(person.id))});
  });
  app.put("/api/auth/password", async (req, res) => {
    const body = v.object(req.body),
      user = { password: (await store.accounts.getPassword(req.user.id)) };
    ensure(
      await checkPassword(body.atual, user.password),
      "Senha atual incorreta.",
      401,
    );
    const password = await hashPassword(body.nova);
    (await store.transaction(async () => {
      ensure((await store.accounts.getPassword(req.user.id)) === user.password, "A senha foi alterada. Entre novamente.", 409);
      (await store.accounts.updatePassword(req.user.id, password));
      (await store.accounts.removeUserSessions(req.user.id));
    }));
    res
      .set("Set-Cookie", sessionCookie("", secureCookie))
      .json({ mensagem: "Senha alterada. Entre novamente." });
  });
  const busy = new Set(), workers = new Set(), jobs = new Map();
  function jobFor(req) {
    const job=jobs.get(req.params.jobId);
    ensure(job && job.companyId===company(req) && job.projectId===req.params.id,"Cálculo não encontrado. Consulte o histórico do projeto.",404);
    return job;
  }
  app.get("/api/projetos/:id/otimizacoes/:jobId",async(req,res)=>{
    const job=jobFor(req);
    res.json({id:job.id,status:job.status,progresso:job.progress,planoId:job.planId,erro:job.error});
  });
  app.post("/api/projetos/:id/otimizacoes/:jobId/parar",edit,async(req,res)=>{
    const job=jobFor(req);
    if(job.status==="calculando") {Atomics.store(job.cancel,0,1);job.cancelRequested=true;}
    res.json({status:job.status,interrupcaoSolicitada:Boolean(job.cancelRequested)});
  });
  function calculate(input, job = null) {
    return new Promise((resolve, reject) => {
      if(workers.size>=2) return reject(new ApiError(429,"O servidor já está calculando outros planos. Tente novamente em instantes."));
      const worker = new Worker(
        new URL("../optimizer-worker.js", import.meta.url),
        { workerData: {...input,cancelBuffer:job?.cancel.buffer} },
      );
      workers.add(worker);
      let settled = false, checkpoint=null;
      const timer = setTimeout(() => {
        worker.terminate();
        if(checkpoint) finish(null,{...checkpoint,search:{...checkpoint.search,limiteTempoAtingido:true,interrompido:Boolean(job?.cancelRequested)}});
        else finish(new ApiError(408,"Tempo de cálculo excedido antes de encontrar um plano completo. Tente a busca aprofundada."));
      }, (input.timeLimitMs || 10000)+5000);
      function finish(error, result) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) reject(error);
        else resolve(result);
      }
      worker.on("message", (message) => {
        // --watch também envia watch:import/watch:require por este canal.
        // Somente mensagens do nosso protocolo concluem uma otimização.
        if(message?.type === "corte:progress") {
          if(message.result?.boards?.length) checkpoint=message.result;
          if(job) job.progress=message.progress;
        } else if (message?.type === "corte:error") {
          finish(
            new ApiError(
              422,
              typeof message.error === "string"
                ? message.error
                : "Falha ao calcular o plano.",
            ),
          );
        } else if (message?.type === "corte:result") {
          if (
            !Array.isArray(message.result?.boards) ||
            !message.result.boards.length
          )
            finish(
              new ApiError(
                500,
                "O cálculo retornou um resultado inválido. Tente novamente.",
              ),
            );
          else finish(null, message.result);
        }
      });
      worker.once("error", (error) => {
        finish(error);
      });
      worker.once("exit", (code) => {
        workers.delete(worker);
        finish(
          new ApiError(
            500,
            code === 0
              ? "O cálculo terminou sem resultado válido. Tente novamente."
              : "O cálculo foi interrompido.",
          ),
        );
      });
    });
  }
  app.get("/api/projetos/:id/planos", async (req, res) => {
    const current = (await project(req)),
      pieces = (await lines(req));
    res.json({
      dados: (await (await store
        .list(company(req), "plan", req.params.id))
        .map((p) => presentPlan(p, current, pieces, req.user.company))),
    });
  });
  app.post("/api/projetos/:id/otimizar", edit, async (req, res) => {
    (await writable(req));
    const current = (await project(req)),
      companyId = company(req);
    ensure(
      !busy.has(companyId),
      "Há um cálculo em andamento nesta empresa.",
      409,
    );
    busy.add(companyId);
    let handedOff=false;
    try {
    (await store.transaction(async () => (await ensureCatalog(store, companyId, (await lines(req))))));
    const machine = (await store.list(companyId, "machine"))[0];
    const currentLines=await lines(req);
    for(const p of currentLines){
      if(p.giroOrigem==="manual")continue;
      const flag=String(p.orientacaoXml||"").trim().toUpperCase();
      if(!["","NONE","N","Y"].includes(flag))
        throw new ApiError(409,"Confirme a orientação da peça "+p.codigo+" em Editar peça. O XML trouxe um código desconhecido.");
      if(["Y","N"].includes(flag)){
        const orientation=importOrientation(p,null,machine.perfilCadastros);
        ensure((p.rotacaoFixa??0)===orientation.rotacaoFixa&&!p.giroPermitido,
          "Reabra o projeto para atualizar a orientação das peças conforme as regras de corte.",409);
      }
    }
    const projectPlans = (await store.list(companyId, "plan", req.params.id)),
      reusableReservations = new Set(
        projectPlans.filter((p) => !p.retalhosRegistrados).map((p) => p.id),
      ),
      reusableScrap = (s) =>
        s.status === "disponivel" ||
        (s.status === "reservado" && reusableReservations.has(s.reservadoPor));
    const candidates = req.body.planoBaseId
      ? [
          (await store.get(
            companyId,
            "plan",
            v.text(req.body.planoBaseId, "Plano base", 100),
          )),
        ]
      : [...projectPlans].reverse();
    if (req.body.planoBaseId)
      ensure(
        candidates[0].projetoId === req.params.id,
        "Plano não encontrado neste projeto.",
        404,
      );
    const currentMaterials = (await store.list(companyId, "material")),
      currentScraps = (await store.list(companyId, "scrap")),
      calculationScraps = currentScraps.map((s) =>
        reusableScrap(s) ? { ...s, status: "disponivel" } : s,
      );
    let baselinePlan = null;
    const baselinePlans=[];
    for (const candidate of candidates.slice(0,20)) {
      if (
        candidate.projectVersion !== current.versao ||
        !Array.isArray(candidate.boards) ||
        !candidate.boards.length
      )
        continue;
      const boards = candidate.boards.map((b) => {
        const source = b.stock?.source,
          pool =
            source === "material"
              ? currentMaterials
              : source === "scrap"
                ? calculationScraps
                : [],
          stock = pool.find((s) => s.id === b.stock?.id);
        return !stock || (source === "scrap" && stock.status !== "disponivel")
          ? null
          : { ...b, stock: { ...stock, source } };
      });
      if (boards.every(Boolean)) {
        baselinePlan = { ...candidate, boards };
        baselinePlans.push(baselinePlan);
      }
    }
    if(req.body.reorientar!==undefined) {
      v.object(req.body.reorientar);
      ensure(req.body.planoBaseId && baselinePlans.length===1,'Gere um plano atual antes de alterar o primeiro corte.',409);
      ensure(['x','y'].includes(req.body.reorientar.eixo),'Sentido do primeiro corte inválido.');
      ensure(!candidates[0].retalhosRegistrados,'Plano já produzido. Não é possível recalcular esta chapa.',409);
      req.body.reorientar={chapa:v.text(req.body.reorientar.chapa,'Chapa',100),eixo:req.body.reorientar.eixo};
    }
    const modes={rapido:{timeLimitMs:3000,attempts:80},equilibrado:{timeLimitMs:10000,attempts:256},aprofundado:{timeLimitMs:30000,attempts:1600}};
    const mode=req.body.modo ?? "equilibrado";
    ensure(Object.hasOwn(modes,mode),"Modo de busca inválido.");
    const input = {
      ...modes[mode],mode,
      baselinePlan,baselinePlans,
      reorientar:req.body.reorientar,
      lines: currentLines,
      materials: (await store.list(companyId, "material")),
      scraps: calculationScraps,
      machine,
      attempts: v.integer(req.body.tentativas ?? modes[mode].attempts, "Tentativas", 1, 2000),
    };
    const run = async (job=null) => {
      const result = await calculate(input,job);
      auditGeometry(result,input.lines);
      const record = await store.transaction(async () => {
      (await writable(req));
      ensure(
        (await project(req)).versao === current.versao,
        "Peças alteradas durante o cálculo. Tente novamente.",
        409,
      );
      ensure(
        (await store.list(companyId, "machine"))[0].versao === machine.versao,
        "Regras de corte alteradas durante o cálculo. Calcule novamente.",
        409,
      );
      for (const board of result.boards) {
        const stock = (await store.get(companyId, board.stock.source, board.stock.id));
        ensure(
          stock.versao === board.stock.versao &&
            (board.stock.source !== "scrap" || reusableScrap(stock)),
          "Chapa ou sobra alterada durante o cálculo. Calcule novamente.",
          409,
        );
      }
      return (await store.create(
        companyId,
        "plan",
        {
          ...presentPlan(result, current, (await lines(req)), req.user.company),
          geradoEm: new Date().toISOString(),
          projetoSnapshot: snapshotProject(current),
          pecasSnapshot: snapshotPieces((await lines(req))),
          projetoId: current.id,
          projectVersion: current.versao,
          status: "revisao",
          autor: req.user.name,
        },
        current.id,
      ));
      }, companyId);
      return presentPlan(record,current,(await lines(req)),req.user.company);
    };
    if(req.body.segundoPlano===true) {
      for(const [id,j] of jobs) if(j.finishedAt && Date.now()-j.finishedAt>3600000)jobs.delete(id);
      // Limita memória sem remover cálculos ativos.
      if(jobs.size>=100) for(const [id,j] of jobs) {if(j.finishedAt){jobs.delete(id);break;}}
      const job={id:randomUUID(),companyId,projectId:req.params.id,status:"calculando",cancel:new Int32Array(new SharedArrayBuffer(4)),progress:{stage:"Preparando o primeiro plano completo",tentativas:0}};
      jobs.set(job.id,job);handedOff=true;
      job.promise=run(job).then(record=>{job.planId=record.id;job.status="concluido";job.progress={...job.progress,metrics:record.metrics};})
        .catch(error=>{job.status="erro";job.error=error instanceof ApiError?error.message:"Não foi possível concluir o cálculo. Tente novamente.";})
        .finally(()=>{job.finishedAt=Date.now();busy.delete(companyId);});
      res.status(202).json({tarefa:job.id,status:job.status});
    } else res.status(201).json({dados:await run()});
    } finally {
      if(!handedOff)busy.delete(companyId);
    }
  });
  app.post("/api/projetos/:id/planos/manual", edit, async (req, res) => {
    (await writable(req));
    const current = (await project(req));
    ensure(
      current.versao === req.body.projectVersion,
      "O projeto mudou. Recarregue.",
      409,
    );
    ensure(
      Array.isArray(req.body.boards) && req.body.boards.length <= 500,
      "Informe até 500 chapas.",
    );
    const machine = (await store.list(company(req), "machine"))[0];
    const boards = (await Promise.all(req.body.boards.map(async (b) => {
      v.object(b);
      ensure(
        Array.isArray(b.pieces) && b.pieces.length <= 500,
        "Informe até 500 posições por chapa.",
      );
      b.pieces.forEach(v.object);
      ensure(
        ["material", "scrap"].includes(b.source),
        "Origem de chapa inválida.",
      );
      const stock = (await store.get(company(req), b.source, b.sourceId));
      ensure(
        b.source !== "scrap" || stock.status === "disponivel",
        "Retalho indisponível.",
        409,
      );
      return {
        id: b.id,
        stock: { ...stock, source: b.source },
        pieces: b.pieces,
      };
    })));
    const checked = validatePlan({ boards, machine }, (await lines(req)));
    auditGeometry(checked,await lines(req));
    checked.analysis = analyzeMaterials(
      checked,
      (await lines(req)),
      (await store.list(company(req), "material")),
      (await store.list(company(req), "scrap")),
    );
    res.status(201).json({
      dados: (await store.create(
        company(req),
        "plan",
        {
          ...presentPlan(checked, current, (await lines(req)), req.user.company),
          geradoEm: new Date().toISOString(),
          projetoSnapshot: snapshotProject(current),
          pecasSnapshot: snapshotPieces((await lines(req))),
          projetoId: current.id,
          projectVersion: current.versao,
          status: "revisao",
          autor: req.user.name,
        },
        current.id,
      )),
    });
  });
  app.put("/api/projetos/:id/planos/:planId", edit, async (req, res) => {
    const original = (await plan(req));
    (await assertCurrent(req, original));
    ensure(
      !original.retalhosRegistrados,
      "Plano já produzido. Crie outro projeto para uma nova execução.",
      409,
    );
    ensure(
      Array.isArray(req.body.boards) && req.body.boards.length <= 500,
      "Informe até 500 chapas e posições.",
    );
    ensure(
      original.versao === req.body.versao,
      "Plano mudou. Recarregue.",
      409,
    );
    const materials = (await store.list(company(req), "material")),
      scraps = (await store.list(company(req), "scrap"));
    const boards = req.body.boards.map((b) => {
      v.object(b);
      ensure(
        Array.isArray(b.pieces) && b.pieces.length <= 500,
        "Informe até 500 posições por chapa.",
      );
      b.pieces.forEach(v.object);
      const pool =
        b.source === "material"
          ? materials
          : b.source === "scrap"
            ? scraps
            : [];
      const stock = pool.find((s) => s.id === b.sourceId);
      ensure(stock, "Material ou retalho não encontrado.");
      ensure(
        b.source !== "scrap" ||
          stock.status === "disponivel" ||
          stock.reservadoPor === original.id,
        "Retalho reservado em outro plano.",
        409,
      );
      ensure(
        typeof b.id === "string" && b.id.length <= 100,
        "Identificação de chapa inválida.",
      );
      ensure(
        Array.isArray(b.pieces) && b.pieces.length <= 500,
        "Lista de posições inválida.",
      );
      return {
        id: b.id,
        stock: { ...stock, source: b.source },
        tree: original.boards.find((previous) => previous.id === b.id)?.tree,
        primeiroCorte:original.boards.find(previous=>previous.id===b.id)?.primeiroCorte,
        pieces: b.pieces.map((p) => ({
          unitId: p.unitId,
          x: p.x,
          y: p.y,
          w: p.w,
          h: p.h,
        })),
      };
    });
    const checked = validatePlan({ ...original, boards }, (await lines(req)));
    // Indicadores e pesquisa de uma revisão automática não descrevem posições manuais novas.
    auditGeometry(checked,await lines(req));
    checked.analysis = analyzeMaterials(checked, (await lines(req)), materials, scraps);
    checked.search = {
      metodo: "Revisão manual validada no servidor.",
      otimoGlobalComprovado: false,
    };
    const result = (await store.transaction(async () => {
      (await releaseScraps(company(req), original));
      if (original.status === "aprovado")
        (await store.update(
          company(req),
          "plan",
          original.id,
          { ...original, status: "revisao" },
          original.versao,
        ));
      return (await store.create(
        company(req),
        "plan",
        {
          ...presentPlan(checked, (await project(req)), (await lines(req)), req.user.company),
          geradoEm: new Date().toISOString(),
          pecasSnapshot: snapshotPieces((await lines(req))),
          status: "revisao",
          autor: req.user.name,
          origem: original.id,
        },
        req.params.id,
      ));
    }));
    res.status(201).json({ dados: result });
  });
  app.post("/api/projetos/:id/planos/:planId/aprovar", edit, async (req, res) => {
    const record = (await plan(req));
    (await assertCurrent(req, record));
    ensure(record.versao === req.body.versao, "Plano mudou. Recarregue.", 409);
    ensure(
      !(await (await store
        .list(company(req), "plan", req.params.id))
        .some((p) => p.retalhosRegistrados)),
      "Este projeto já teve a produção confirmada.",
      409,
    );
    const currentMachine = (await store.list(company(req), "machine"))[0];
    ensure(
      currentMachine.versao === record.machine.versao,
      "Regras de corte alteradas. Gere um novo plano.",
      409,
    );
    for (const b of record.boards)
      if (b.stock.source === "material") {
        const m = (await store.get(company(req), "material", b.stock.id));
        ensure(
          m.versao === b.stock.versao,
          "Cadastro da chapa alterado. Recalcule ou salve outra revisão.",
          409,
        );
      }
    const checked = validatePlan(record, (await lines(req)));
    auditGeometry(checked,await lines(req));
    const result = (await store.transaction(async () => {
      for (const other of (await store.list(company(req), "plan", req.params.id)))
        if (other.id !== record.id && other.status === "aprovado") {
          (await releaseScraps(company(req), other));
          (await store.update(
            company(req),
            "plan",
            other.id,
            { ...other, status: "revisao" },
            other.versao,
          ));
        }
      for (const b of checked.boards)
        if (b.stock.source === "scrap") {
          const current = (await store.get(company(req), "scrap", b.stock.id));
          ensure(
            current.status === "disponivel" ||
              (current.status === "reservado" &&
                current.reservadoPor === record.id),
            "Retalho já reservado por outro trabalho.",
            409,
          );
          ensure(
            materialKey(current) === materialKey(b.stock) &&
              [
                "material",
                "acabamento",
                "espessura",
                "largura",
                "comprimento",
                "refilos",
              ].every(
                (k) =>
                  JSON.stringify(current[k]) === JSON.stringify(b.stock[k]),
              ),
            "O retalho foi alterado. Recalcule.",
            409,
          );
          (await store.update(
            company(req),
            "scrap",
            current.id,
            { ...current, status: "reservado", reservadoPor: record.id },
            current.versao,
          ));
        }
      return (await store.update(
        company(req),
        "plan",
        record.id,
        {
          ...checked,
          status: "aprovado",
          aprovadoPor: req.user.name,
          aprovadoEm: new Date().toISOString(),
        },
        record.versao,
      ));
    }));
    res.json({
      dados: presentPlan(result, (await project(req)), (await lines(req)), req.user.company),
    });
  });
  app.post("/api/projetos/:id/planos/:planId/liberar", edit, async (req, res) => {
    const record = (await plan(req));
    ensure(!record.retalhosRegistrados, "Plano já produzido.", 409);
    const result = (await store.transaction(async () => {
      (await releaseScraps(company(req), record));
      return (await store.update(
        company(req),
        "plan",
        record.id,
        { ...record, status: "revisao" },
        req.body.versao,
      ));
    }));
    res.json({ dados: result });
  });
  app.get("/api/projetos/:id/planos/:planId/relatorio", async (req, res) => {
    const record = (await plan(req)),
      report = buildReport(
        record,
        record.projetoSnapshot || (await project(req)),
        (await lines(req)),
        req.user.company,
      );
    ensure(
      report,
      "Este plano antigo não tem o desenho completo. Gere outro plano.",
      409,
    );
    res.json({ dados: report });
  });
  app.get(
    "/api/projetos/:id/planos/:planId/relatorio.pdf",
    async (req, res) => {
      const record = (await plan(req)),
        report = buildReport(
          record,
          record.projetoSnapshot || (await project(req)),
          (await lines(req)),
          req.user.company,
        );
      ensure(
        report,
        "Este plano antigo não tem o desenho completo. Gere outro plano.",
        409,
      );
      const pdf = await renderPlanPdf(report);
      res
        .type("application/pdf")
        .attachment(`plano-de-corte-${record.id}.pdf`)
        .send(pdf);
    },
  );
  app.get("/api/projetos/:id/planos/:planId/etiquetas.pdf", async (req, res) => {
    const record = (await plan(req));
    ensure(Array.isArray(record.pecasSnapshot) && record.pecasSnapshot.length,
      "Este plano antigo não preservou a ficha original das peças. Gere uma nova revisão para obter etiquetas.", 409);
    const report = buildReport(
      record, record.projetoSnapshot || (await project(req)), (await lines(req)), req.user.company,
    );
    ensure(report, "Este plano antigo não tem o desenho completo. Gere outro plano.", 409);
    const pdf = await renderLabelsPdf(report);
    res.type("application/pdf").attachment(`etiquetas-${record.id}.pdf`).send(pdf);
  });
  app.get("/api/projetos/:id/planos/:planId/exportar", async (req, res) => {
    const record = (await plan(req));
    (await assertCurrent(req, record));
    ensure(
      record.status === "aprovado",
      "Aprove o plano antes de exportar.",
      409,
    );
    res.attachment(`plano-${record.id}.json`).json({
      ...presentPlan(
        record,
        record.projetoSnapshot || (await project(req)),
        (await lines(req)),
        req.user.company,
      ),
      formato: "plano-interno-corte-oficina-v1",
      aviso:
        "Arquivo de revisão. Exportação Titanium .lote pendente de validação.",
    });
  });
  app.get("/api/projetos/:id/planos/:planId/pacote.zip", async (req, res) => {
    const record = await plan(req);
    await assertCurrent(req, record);
    res.type("application/zip").attachment(`conferencia-${record.id}.zip`)
      .send(await buildJobPackage(record, req.user.company));
  });
  app.get("/api/projetos/:id/planos/:planId/sequencia", async (req, res) => {
    const record = await plan(req);
    ensure(req.query.formato === undefined || req.query.formato === "csv", "Formato de sequência inválido.");
    const packet = buildCutSequence(record);
    res.set("Cache-Control", "no-store");
    if (req.query.formato === "csv") {
      res.type("text/csv; charset=utf-8").attachment(`conferencia-cortes-${record.id}.csv`).send(sequenceCsv(packet));
    } else res.attachment(`conferencia-cortes-${record.id}.json`).json(packet);
  });
  app.post("/api/projetos/:id/planos/:planId/retalhos", edit, async (req, res) => {
    const record = (await plan(req));
    (await assertCurrent(req, record));
    ensure(record.versao === req.body.versao, "Plano mudou. Recarregue.", 409);
    ensure(record.status === "aprovado", "Aprove o plano primeiro.", 409);
    ensure(
      req.body.produzidos === true,
      "Confirme que os retalhos já existem fisicamente.",
    );
    ensure(
      !record.retalhosRegistrados,
      "Retalhos deste plano já registrados.",
      409,
    );
    v.text(req.body.local, "Local");
    const result = (await store.transaction(async () => {
      const generated = [];
      for (const b of record.boards) {
        if (b.stock.source === "scrap") {
          const old = (await store.get(company(req), "scrap", b.stock.id));
          ensure(
            old.reservadoPor === record.id && old.status === "reservado",
            "Reserva do retalho foi alterada.",
            409,
          );
          (await store.update(
            company(req),
            "scrap",
            old.id,
            { ...old, status: "utilizado" },
            old.versao,
          ));
        }
        for (const r of b.retalhos)
          if (
            Math.min(r.w, r.h) >= record.machine.minimoRetalhoLargura &&
            Math.max(r.w, r.h) >= record.machine.minimoRetalhoComprimento
          ) {
            generated.push(
              (await store.create(company(req), "scrap", {
                fornecedor: b.stock.fornecedor || "",
                linha: b.stock.linha || "",
                classificacao:b.stock.classificacao || "",
                descricaoMaterial: b.stock.descricaoMaterial || "",
                codigoMaterial: b.stock.codigoMaterial || "",
                material: b.stock.material,
                acabamento: b.stock.acabamento,
                espessura: b.stock.espessura,
                comprimento: r.w,
                largura: r.h,
                refilos: { esquerda: 0, direita: 0, superior: 0, inferior: 0 },
                custo: 0,
                codigo: "R-" + randomUUID().slice(0, 8),
                local: v.text(req.body.local, "Local"),
                status: "disponivel",
                origem: record.id,
                origemPlanoId: record.id,
                origemProjetoId: req.params.id,
                origemProjeto: (await project(req)).nome,
                origemPedido: (await project(req)).pedido,
                origemChapa: b.id,
                origemChapaNumero: record.boards.indexOf(b) + 1,
                origemRetalhoId:
                  r.id || `${b.id}:r${b.retalhos.indexOf(r) + 1}`,
              })),
            );
          }
      }
      (await store.update(
        company(req),
        "plan",
        record.id,
        {
          ...record,
          retalhosRegistrados: true,
          retalhosGerados: generated.map((r) => ({
            id: r.id,
            chapa: r.origemChapa,
            retalho: r.origemRetalhoId,
          })),
        },
        req.body.versao,
      ));
      return generated;
    }));
    res.status(201).json({ dados: result });
  });
  return { close: async () => { await Promise.all([...workers].map(w=>w.terminate())); await Promise.all([...jobs.values()].map(j=>j.promise)); jobs.clear(); } };
}
