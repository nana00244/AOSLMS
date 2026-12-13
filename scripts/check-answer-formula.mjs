// Authoring checks use a small arithmetic language. Never execute curriculum text as JS.
export function answerFromFormula(formula) {
  let input = formula.trim();
  function take(token) {
    if (!input.startsWith(token)) return false;
    input = input.slice(token.length).trimStart();
    return true;
  }
  function group() {
    if (!take('(')) throw Error('Expected opening parenthesis');
    const result = sum();
    if (!take(')')) throw Error('Expected closing parenthesis');
    return result;
  }
  function atom() {
    if (input.startsWith('(')) return group();
    if (take('sqrt')) return Math.sqrt(group());
    if (take('floor')) return Math.floor(group());
    if (take('round')) return Math.round(group());
    const value = /^(?:\d+\.?\d*|\.\d+)/.exec(input)?.[0];
    if (!value) throw Error('Expected a number');
    take(value);
    return Number(value);
  }
  function power() {
    if (take('-')) return -power();
    if (take('+')) return power();
    const n = atom();
    return take('^') ? n ** power() : n;
  }
  function product() {
    let n = power();
    while (input.startsWith('*') || input.startsWith('/')) {
      if (take('*')) n *= power();
      else {
        take('/');
        n /= power();
      }
    }
    return n;
  }
  function sum() {
    let n = product();
    while (input.startsWith('+') || input.startsWith('-')) {
      if (take('+')) n += product();
      else {
        take('-');
        n -= product();
      }
    }
    return n;
  }
  const value = sum();
  if (input || !Number.isFinite(value)) throw Error('Invalid arithmetic formula');
  return value;
}
