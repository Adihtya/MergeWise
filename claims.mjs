// Conservative English signals. A request for permission is weaker than a commitment.
const withdraw =
  /(?:^|\n)\s*\/(?:unassign|unclaim|release)\b|\b(?:unassign me|(?:don't|do not|please don't) assign (?:this to )?me|i(?:'m| am) no longer interested|i(?:'m| am)? (?:no longer|not|can't|cannot|won't|am unable to|will not) (?:be |able to )?(?:work|take|continue|finish|do|pursue|pick)|i(?:'m| am) (?:stepping away|dropping this)|free to take (?:this|it)|someone else can take (?:this|it))/i;
const working =
  /(?:^|\n)\s*\/claim\b|\bi(?:'m| am) (?:already |currently |actively )?(?:working on|tackling|implementing|fixing|taking|picking up) (?:this|it|the (?:issue|fix|bug|task)|a fix)\b|\bi(?:'ll| will| have started| started|'ve started) (?:work(?:ing)? on|take|tackle|fix|pick up|handle|implement|claim) (?:this|it|the (?:issue|fix|bug|task))\b|\bi(?:'ll| will) (?:open|submit|send) a (?:pr|pull request)\b/i;
const interest =
  /(?:^|\n)\s*\/assign(?:\s+(?:me|@me))?\s*(?:$|\n)|\b(?:assign (?:this (?:issue )?to )?me|(?:can i|could i|may i|i'd like to|i would like to|i want to|i'd love to|i can) (?:please )?(?:work on|take|tackle|fix|pick up|claim) (?:this|it|the issue)\b|i(?:'m| am) interested in (?:working on )?this\b)/i;

export function detectClaims(comments, now = Date.now()) {
  const people = new Map();
  for (const c of comments) {
    const time = Date.parse(c?.createdAt);
    if (
      !Number.isFinite(time) ||
      time > now ||
      now - time > 30 * 86400000 ||
      typeof c.body !== "string" ||
      c.isMinimized ||
      c.author?.__typename !== "User" ||
      !c.author.login ||
      !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+#issuecomment-\d+$/.test(
        c.url,
      )
    )
      continue;
    const author = c.author.login;
    const text = c.body
      .replace(/\r/g, "")
      .replace(/<!--[^]*?(?:-->|$)/g, "")
      .replace(/(?:```|~~~)[^]*?(?:```|~~~|$)/g, "")
      .replace(/^[ \t]*>.*$/gm, "")
      .replace(/`[^`\n]*`/g, "")
      .replace(/’/g, "'")
      .trim();
    if (withdraw.test(text)) {
      people.delete(author);
      continue;
    }
    const active = text
      .split(/(?<=[.!?])\s+|\n/)
      .some((sentence) => !sentence.endsWith("?") && working.test(sentence));
    if (!active && (!interest.test(text) || people.get(author)?.active))
      continue;
    people.set(author, { author, active, url: c.url, createdAt: c.createdAt });
  }
  return [...people.values()].sort(
    (a, b) =>
      Number(b.active) - Number(a.active) ||
      Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
}
