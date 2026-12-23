// NCC#526 (NCC-7): older question strings carry the question and what it does
// in one text. The question is the heading; what follows it is the body.
export function splitQuestion(message: string): { heading: string; body: string } {
  const at = message.search(/[?？؟]/);
  if (at < 0) return { heading: message, body: '' };
  return { heading: message.slice(0, at + 1), body: message.slice(at + 1).trim() };
}
