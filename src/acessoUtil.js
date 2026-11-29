// Mensagem de acesso ao app para enviar à aluna (copiar e colar onde quiser).
import { APP_URL } from './config'

export function mensagemAcesso({ nome, email, senha }) {
  const primeiro = (nome || '').trim().split(/\s+/)[0] || ''
  return [
    `Olá${primeiro ? `, ${primeiro}` : ''}! Seu acesso ao app EM Team está pronto.`,
    '',
    `Acesse: ${APP_URL}`,
    `E-mail: ${email}`,
    `Senha: ${senha}`,
    '',
    'Para instalar o app no celular:',
    '• iPhone: abra o link no Safari, toque em Compartilhar (o quadrado com a seta para cima) e depois em "Adicionar à Tela de Início".',
    '• Android: abra o link no Chrome, toque no menu ⋮ e depois em "Instalar app" (ou "Adicionar à tela inicial").',
    '',
    'Depois de entrar, você pode trocar a senha no ícone de pessoa, no canto de cima, em "Trocar senha".',
  ].join('\n')
}

// Copia o texto; se o navegador não permitir, seleciona o campo para copiar manualmente.
export async function copiarTexto(texto, campo) {
  try { await navigator.clipboard.writeText(texto); return true } catch { /* segue para o plano B */ }
  try { if (campo) { campo.focus(); campo.select(); return document.execCommand('copy') } } catch { /* idem */ }
  return false
}
