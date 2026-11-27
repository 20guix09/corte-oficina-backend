// Regras compartilhadas pelo formulário e pela API de acesso.
export function accessFieldError(name, value, data = {}, newPassword = false) {
  const titles = {nome:"Nome", empresa:"Empresa", email:"E-mail", senha:"Senha", confirmar:"Confirmação de senha"};
  if (name === "convite") return typeof value === "string" && value.trim().length > 0 && value.length <= 256 ? "" : "Informe o código de convite da instalação.";
  if (name === "termos") return value === true ? "" : "Confirme o aceite para continuar.";
  if (name === "telefone") {
    if (value === undefined || value === "") return "";
    if (typeof value !== "string" || !/^[0-9() -]{0,24}$/.test(value)) return "Telefone inválido.";
    const digits = value.replace(/\D/g, "");
    return /^\d{10,11}$/.test(digits) ? "" : "Informe o telefone com DDD e 10 ou 11 dígitos.";
  }
  if (!titles[name]) return "";
  if (typeof value !== "string" || !value.trim()) return titles[name] + ": preencha este campo.";
  const max = {nome:120, empresa:120, email:180, senha:128, confirmar:128}[name];
  if (value.length > max) return titles[name] + ": use até " + max + " caracteres.";
  if (name === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) return "Digite um e-mail válido.";
  if (name === "senha" && newPassword && value.trim().length < 10) return "Use pelo menos 10 caracteres na senha.";
  if (name === "confirmar" && value !== data.senha) return "As senhas precisam ser iguais.";
  return "";
}
