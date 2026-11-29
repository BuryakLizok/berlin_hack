import { correctedDemoName, demoName } from '../shared/demo-names.js';
import { GameError } from './catalog.mjs';
import { guideLines } from './guide-lines.mjs';

const ignore = { intent: 'ignore' };
const request = /^(?:(?:can|could|would|will) you\s+)?(?:draw|summon|spawn|create|conjure|make|generate|bring|give)(?:\s+(?:me|us))?\s+(.+)$/i;
const want = /^(?:i(?:'d like| would like| want| need)|(?:can|could|may) i (?:have|get))\s+(.+)$/i;
const social = /^(?:hi|hello|hey|thanks|thank you|how are you|who are you)[!.?]*$/i;
const subject = /^(?:i|we|you|they|he|she|it|that|this|there|my|your|let's|can|could|why|when|who|where|how|what|is|are|do|did|would|tell|stop|wait|listen|help|say|open|close|pass|call|turn|look|move|go|jump|attack|play|talk|come|take|remember|explain|repeat)\b/i;
const commonObject = /^(?:an? |the )?(?:(?:small|big|large|long|short|curved|red|green|golden|magic|fire|wooden|stone) )*(?:banana|baguette|bridge|plank|box|crate|torch|flashlight|lantern|stone|rock|sword|wand|trampoline|ladder|rope|ball|apple|breadstick)s?$/i;
const negated = /\b(?:don['’]?t|do not|never|no longer|not now|no thanks)\b/i;
const trim = text => text.replace(/^[\s,.:;!?]+|[\s,.:;!?]+$/g, '');

export async function voiceIntent(transcript, interpret) {
  if (typeof transcript !== 'string' || transcript.length > 1200)
    throw new GameError(400, 'That voice turn was too long.');
  const text = trim(transcript.replace(/\bfirewand\b/gi, 'fire wand').replace(/\s+/g, ' '));
  if (!text || negated.test(text)) return ignore;
  const addressed = /^(?:hey[, ]+)?vesper\b|\bvesper$/i.test(text);
  const direct = trim(text.replace(/^(?:hey[, ]+)?vesper\b|\bvesper$/gi, ''));
  const words = trim(direct.replace(/\bplease\b[\s,]*/gi, ' ').replace(/\s+/g, ' '));
  if (/^(?:new round|restart the game)$/i.test(words) || (addressed && /^start over$/i.test(words))) return { intent: 'restart' };
  if (!words && !addressed) return ignore;
  if (social.test(words) || (!words && addressed))
    return { intent: 'reply', cue: 'hello', reply: guideLines.hello };
  const object = request.exec(words)?.[1] || want.exec(words)?.[1];
  const summon = name => ({ intent: 'summon', prompt: correctedDemoName(trim(name)) ?? trim(name).slice(0, 100) });
  if (object && !subject.test(object) && !/^(?:to|sure|sense|it|way|a decision|up|out|laugh|smile|happy|fun of)\b/i.test(object) &&
      (demoName(object) || commonObject.test(object) || /\b(?:draw|summon|spawn|create|conjure|generate|make (?:me|us))\b/i.test(words)))
    return summon(object);
  if (demoName(words) || commonObject.test(words)) return summon(words);
  if (/^(?:what (?:do (?:you|we) need|should (?:we|i) (?:do|spawn|draw))|any hints|give me a hint|how do i play)$/i.test(words))
    return { intent: 'reply', cue: 'help', reply: guideLines.help };
  const result = interpret ? await interpret(text).catch(() => null) : null;
  if (result?.intent === 'request' && typeof result.object === 'string' && trim(result.object))
    return summon(result.object);
  if (result?.intent === 'reply' && typeof result.reply === 'string' && result.reply.trim())
    return { intent: 'reply', reply: result.reply.trim().slice(0, 140) };
  // While the interpreter is offline, accept short object labels conservatively.
  if (!result && /^(?:an?|the)\s+(?:(?:small|big|large|long|short|curved|bright|red|blue|green|yellow|golden|magic|wooden|stone|paper)\s+)*[a-z][a-z-]*$/i.test(words))
    return summon(words);
  if (addressed || /^(?:help|what can (?:i|you) do|how do i play)$/i.test(words))
    return { intent: 'reply', cue: 'help', reply: guideLines.help };
  return ignore;
}
