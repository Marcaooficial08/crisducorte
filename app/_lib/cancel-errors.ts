// Mensagens do cancelamento pelo cliente (cancelBooking). Ficam fora do arquivo "use server":
// ele só pode exportar funções async, senão o Next recusa a action em produção (500).
export const CANCEL_ERRORS = {
  UNAUTHENTICATED: "Faça login para cancelar.",
  INVALID: "Reserva inválida.",
  NOT_FOUND: "Reserva não encontrada.",
  FORBIDDEN: "Sem permissão para cancelar esta reserva.",
  PAST: "Essa reserva já passou e não pode ser cancelada.",
} as const;
