/*!
 * MIT License. Copyright (c) 2026 Onur Kesim
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software
 * and associated documentation files (the "Software"), to deal in the Software without
 * restriction, including without limitation the rights to use, copy, modify, merge, publish,
 * distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
 * Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
 * BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
// One card for several partner sites. It shows every address and the whole text of every
// request, before anything is sent. A yes covers exactly those requests, each one time, for
// two minutes. A request with one other character in it is not covered: it gets a card of its
// own, which also shows its whole text. No card here offers "always allow", so a yes never
// reaches further than the words on the screen. A request that is very long, or that holds
// anything but plain letters, digits and punctuation on one line, is not sent at all: nobody
// can agree to what they cannot read. The page should call SharedConsent.granted.clear() at the
// start and end of each message to the assistant, so that a yes or a no never carries over.
//
// It relies on the reference runtime asking for consent one request at a time, as it does
// today (engine.askVisitor). To reuse it on another site built on that runtime: set
// SharedConsent.source to a function that returns the questions your page is about to ask,
// each as {name, host, text}, and call SharedConsent.answer(info, chatElement) first in the
// engine's onConsent hook. It answers "allow" or "decline". It imports nothing.

const LASTS = 120000;
/** The longest request a card shows. A longer one is not sent. */
const LONGEST = 400;
// What a request may be written with: one line of letters, digits, spaces and common punctuation.
// Anything else can hide or reorder words on the screen, so a request that holds it is not sent.
const PLAIN = /^[\x20-\x7e\u00a1-\u00ac\u00ae-\u024f\u2013\u2014\u2018\u2019\u201c\u201d\u20ac]*$/;
/** An address that may wrap after a dot, and nowhere else. */
const dots = (el, host) => { host.split(".").forEach((part, i) => { if (i) el.append(".", document.createElement("wbr")); el.append(part); }); return el; };
const id = (host, text) => `${host}\n${text}`;

export class SharedConsent {
  static granted = new Map();

  /** Returns the questions the page is about to ask: [{name, host, text}]. The page sets it. */
  static source = () => [];

  /** Called with the hosts the visitor agreed to contact, and the exact words each one gets. The page may set it. */
  static onAllow = () => {};

  /** The page sets this to true while a message to the assistant runs, and to false when it has ended. */
  static inMessage = undefined;

  /**
   * :param info: The runtime's request for consent: peerOrigin (host), peerLabel and requestText.
   * :param chat: The element that holds the chat's messages.
   * :return: A promise of "allow" or "decline".
   */
  static answer(info, chat, now = Date.now()) {
    const key = id(info.peerOrigin, info.requestText);
    const grant = SharedConsent.granted.get(key);
    SharedConsent.granted.delete(key);
    if (grant && now < grant.until) {
      // Only a company whose request really came counts as asked.
      if (grant.decision === "allow") SharedConsent.onAllow([String(info.peerOrigin)], String(info.requestText));
      return Promise.resolve(grant.decision);
    }
    const questions = SharedConsent.source();
    // Not one of the prepared questions: a card of its own, with every character of the request.
    if (!questions.some((q) => id(q.host, q.text) === key)) {
      const text = String(info.requestText);
      if (text.length > LONGEST || !PLAIN.test(text)) {
        SharedConsent.note(chat, `The assistant tried to send a request to ${String(info.peerOrigin)} that is ${text.length > LONGEST ? `longer than ${LONGEST} characters` : "written with characters this page does not accept in a request"}. It was not sent.`);
        return Promise.resolve("decline");
      }
      return SharedConsent.show([{ name: String(info.peerLabel || info.peerOrigin), host: String(info.peerOrigin), text }], chat, true).then((decision) => {
        if (decision === "allow") SharedConsent.onAllow([String(info.peerOrigin)], text);
        return decision;
      });
    }
    return SharedConsent.show(questions, chat).then((decision) => {
      SharedConsent.granted.clear();
      // The page sets inMessage to false when the message to the assistant has ended: then nothing more is granted.
      for (const q of questions) {
        const other = id(q.host, q.text);
        if (other !== key && SharedConsent.inMessage !== false) SharedConsent.granted.set(other, { decision, until: Date.now() + LASTS });
      }
      if (decision === "allow") SharedConsent.onAllow([String(info.peerOrigin)], String(info.requestText));
      return decision;
    });
  }

  /** A plain line in the chat, from the page and not from the assistant. */
  static note(chat, text) {
    const line = Object.assign(document.createElement("div"), { className: "ns-msg bot ns-consent own-consent", textContent: text });
    chat.append(line);
    line.scrollIntoView({ block: "nearest" });
  }

  static show(questions, chat, unexpected = false) {
    const node = (tag, className, text = "") => Object.assign(document.createElement(tag), { className, textContent: text });
    return new Promise((resolve) => {
      const card = node("div", `ns-msg bot ns-consent ${unexpected ? "own-consent" : "shared-consent"}`);
      const list = node("ul", "shared-consent-list");
      for (const q of questions) {
        const item = node("li", "");
        item.append(node("b", "", q.name), dots(node("span", "shared-consent-host", ""), q.host), node("span", "shared-consent-text", q.text));
        list.append(item);
      }
      const buttons = node("div", "ns-consent-actions");
      const many = questions.length > 1;
      // The card allows these questions. Each one goes out when the assistant asks that company.
      for (const [decision, label, className] of [["allow", many ? `Allow these ${questions.length} questions` : unexpected ? "Send this request" : "Allow this question", ""], ["decline", "Don’t send", "ghost"]]) {
        const button = node("button", className, label);
        button.dataset.d = decision;
        button.addEventListener("click", () => {
          buttons.replaceWith(node("div", "ns-consent-done", decision === "allow" ? (unexpected ? "✓ Sent" : "✓ Allowed") : "✕ Not sent"));
          resolve(decision);
        }, { once: true });
        buttons.append(button);
      }
      const title = unexpected
        ? "The assistant wants to send this request, which is not one of the prepared questions. Read all of it before you answer."
        : many ? `May the assistant ask these ${questions.length} companies? Each one gets these words and nothing else.` : "May the assistant ask this company? It gets these words and nothing else.";
      card.append(node("div", "ns-consent-title", title), list, buttons);
      chat.append(card);
      // Show the card from its first line, not from its buttons.
      chat.scrollTop = card.offsetTop - chat.offsetTop - 8;
      card.scrollIntoView({ block: "nearest" });
    });
  }
}
