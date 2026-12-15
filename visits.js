// Count this visit for the admin dashboard's Analytics tab (Site visits), with
// the ?ref= of the link that was followed: igotahunch.com/?ref=ig_bio counts
// under ig_bio. Once per browser session, so a reload, another page or coming
// back from sign-in doesn't count again.
// The same file runs on igotahunch.com and hnchapp.com: change both together.
(() => {
  const VISITS = "https://api.helloping.ai/api/v1/site/visits";
  const STORAGE_KEY = "hnch-visit-counted";

  try {
    if (sessionStorage.getItem(STORAGE_KEY)) return;
    sessionStorage.setItem(STORAGE_KEY, "1");
  } catch {
    // Storage can be blocked (private mode); the visit still counts.
  }

  const ref = new URLSearchParams(window.location.search).get("ref") ?? "";
  const url = `${VISITS}?ref=${encodeURIComponent(ref)}`;
  try {
    if (navigator.sendBeacon(url)) return;
  } catch {
    // No sendBeacon (an old browser): the keepalive fetch below.
  }
  fetch(url, { method: "POST", mode: "no-cors", keepalive: true }).catch(() => {});
})();
