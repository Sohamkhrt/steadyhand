/** Sent to the worker when an auto-click lands on a link that opens a new tab. */
export interface OpenTab {
  openTab: string;
}

export interface SiteReply {
  site: string;
}
