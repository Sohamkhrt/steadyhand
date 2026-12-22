import type { SiteReply } from '../shared/messages';
import { runSteadier } from './controller';

runSteadier();

// The popup asks which site it is on. Only the top page answers.
if (window === window.top) {
  chrome.runtime.onMessage.addListener((message, _sender, reply: (r: SiteReply) => void) => {
    if (message === 'site') reply({ site: location.hostname });
  });
}
