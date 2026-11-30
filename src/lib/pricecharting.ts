// A link out to PriceCharting's own search for an issue. Longbox does not copy
// PriceCharting's prices: their data is licensed for internal use only, and
// showing it to members needs a commercial licence from them. The link is for
// an admin to look a book up while deciding the Longbox recommended price.

export function priceChartingUrl(title: string, issue: string) {
  const words = `${title} ${issue.trim().replace(/^#/, '')}`.replace(/\s+/g, ' ').trim()
  return `https://www.pricecharting.com/search-products?${new URLSearchParams({ type: 'prices', q: words })}`
}
