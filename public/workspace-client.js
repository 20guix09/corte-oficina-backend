// Permite atualizar Pages e servidor em momentos diferentes durante a publicação.
export async function readWorkspace(api, projectId) {
  try {
    return await api('/api/workspace' + (projectId ? '?projeto=' + encodeURIComponent(projectId) : ''));
  } catch (error) {
    if (error.status !== 404 || error.message !== 'Rota não encontrada.') throw error;
  }
  // Compatibilidade apenas com a ausência da rota nova. Não repete login nem gravações.
  const base = projectId ? '/api/projetos/' + encodeURIComponent(projectId) : null;
  const routes = ['/api/auth/me','/api/materiais','/api/retalhos','/api/maquina',
    ...(base ? [base,base+'/pecas',base+'/planos'] : ['/api/projetos'])];
  const [user,materials,scraps,machine,project,pieces,plans] = await Promise.all(routes.map(url=>api(url).then(r=>r.dados)));
  return {dados:{user,materials,scraps,machine,...(base
    ? {project,pieces,plans,prepareCatalog:pieces.length>0}
    : {projects:project})}};
}
