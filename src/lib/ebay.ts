// Links out to eBay. Longbox does not copy eBay's prices; it sends the member
// to eBay's own sold listings for the issue.

/** eBay Partner Network campaign id (10 digits), if one is set up. Links then earn commission. */
function campaignId() {
  const id = process.env.EBAY_CAMPAIGN_ID?.trim() ?? ''
  return /^\d{6,12}$/.test(id) ? id : null
}

/** True when eBay links carry Longbox's affiliate tracking, so the page must say so. */
export const ebayLinksEarn = () => campaignId() !== null

/** eBay's sold listings for one issue, inside eBay's comics category. */
export function ebaySoldUrl(title: string, issue: string) {
  const words = `${title} ${issue.trim().replace(/^#/, '')}`.replace(/\s+/g, ' ').trim()
  const query = new URLSearchParams({ _nkw: words, _sacat: '63', LH_Sold: '1', LH_Complete: '1' })
  const campaign = campaignId()
  if (campaign) {
    // eBay Partner Network tracking for ebay.com
    for (const [k, v] of [['mkevt', '1'], ['mkcid', '1'], ['mkrid', '711-53200-19255-0'], ['campid', campaign], ['toolid', '10001']]) {
      query.set(k, v)
    }
  }
  return `https://www.ebay.com/sch/i.html?${query}`
}
