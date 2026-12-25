import { BRAND, type MatrixPage } from './content'
import { dualUnits, engineeringFor } from './engineering'
export function pageFAQs(page: MatrixPage) {
  const subject = page.title.replace(/^STS-[A-Z0-9-]+\s*·\s*/, '')
  const e = engineeringFor(page)
  const roof = !e.masonry && !e.panel
  const orderUnit = e.paving
    ? 'paving modules including the joint'
    : e.coping
      ? 'linear runs with separately counted corners'
      : e.panel
        ? 'effective sheet widths and cut lengths per slope'
        : 'numbered units, joints and edge pieces'
  const evidence = e.resin
    ? 'sheet thickness, weathering and thermal movement'
    : e.metal
      ? 'alloy, finish and corrosion exposure'
      : e.stone
        ? 'stone source, flexural properties and attachment details'
        : e.paving
          ? 'abrasion, wet slip and freeze exposure'
          : 'moisture exposure, support details and dimensional variation'
  const common = [
    {
      q: `Which dimensions should I confirm for ${subject}?`,
      a: `Send the dimensioned drawing or selected format. The current reference is ${dualUnits(page.dimensions)}. Final tolerances are agreed against the approved sample.`,
    },
    {
      q: `How is water absorption assessed for ${subject}?`,
      a: `${page.absorption} Ask for a batch test report when water exposure or freeze-thaw duty is critical.`,
    },
    {
      q: `What should be specified for cold-climate use?`,
      a: `${page.freezeThaw} State the project's minimum winter temperature and local code requirements in the RFQ.`,
    },
    {
      q: `What information is needed before quotation or replication?`,
      a: `Confirm the selected profile, finish, quantity, project climate and destination port. ${BRAND} will review matching accessories and export packing with the drawing. For historic replication send measured drawings or fragments; allow a preliminary 7–15 day sample-firing target, subject to review and approval.`,
    },
    {
      q: `Can ${subject} be independently tested against an overseas specification?`,
      a: 'Independent batch testing may be arranged to an agreed standard, edition and sampling plan where applicable. A reference to ASTM C1167 or EN 1304 does not imply that this product or batch is certified or compliant.',
    },
    {
      q: `How should ${subject} be packed and how many spares should I order?`,
      a: 'Agree the packing design and ISPM-15 treatment where applicable, photograph each crate and reserve project-specific spares. A preliminary planning allowance is 3–5% for simple roofs and 8–10% for complex roofs; validate this against the design and shipment. A 20GP estimate of 400–500 m² (4,306–5,382 sq ft) of complete glazed roof sets is indicative only; confirm gross weight, crates and route limits.',
    },
  ]
  if (roof) return common
  return [
    common[0],
    {
      q: `How should I estimate quantities for ${subject}?`,
      a: `Use ${orderUnit}. Reconcile the measured layout against the approved module and list special pieces separately. Keep the cut allowance separate from stock reserved for later repairs.`,
    },
    {
      q: 'What needs independent verification?',
      a: `Request dated evidence for ${evidence}. Identify the test method, manufacturing lot and sampling party. Arrange third-party batch testing before dispatch if the contract calls for it.`,
    },
    {
      q: 'Can I approve the finish remotely?',
      a: 'Request a physical sample and a daylight video of adjacent pieces from the proposed batch. Include an agreed color reference in the frame and retain the signed sample for receiving inspection.',
    },
    {
      q: 'How do I compare export quotations?',
      a: `Compare the same revision of the drawing, with ${orderUnit} shown on each quotation. Ask for separate lines for accessories, sample costs, inspection and packing. Check which delivery terms and destination charges are included.`,
    },
    {
      q: 'How many units fit in one container?',
      a: 'Ask for the packed dimensions and gross mass of each bundle or crate. Check the proposed arrangement against door clearance, stacking restrictions and route payload. Confirm replacement pieces by batch and photograph the packing sequence before release.',
    },
  ]
}
