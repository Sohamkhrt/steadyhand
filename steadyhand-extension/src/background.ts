import { loadState, onStateChange, saveSettings } from './shared/settings';

// Lets content scripts read the practice setting and hand recent movement to the next page.
void chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' });

async function showState(enabled: boolean): Promise<void> {
  await chrome.action.setBadgeBackgroundColor({ color: '#35414a' });
  await chrome.action.setBadgeTextColor({ color: '#eef2f4' });
  await chrome.action.setBadgeText({ text: enabled ? '' : 'off' });
}

async function refreshBadge(): Promise<void> {
  await showState((await loadState()).enabled);
}

chrome.runtime.onInstalled.addListener(({ reason }) => {
  void refreshBadge();
  if (reason === 'install') void chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') });
});

chrome.runtime.onStartup.addListener(() => void refreshBadge());

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'toggle') await saveSettings({ enabled: !(await loadState()).enabled });
});

onStateChange((change) => {
  if (change.enabled !== undefined) void showState(change.enabled);
});
