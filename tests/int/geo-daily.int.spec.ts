import { expect, it } from 'vitest'
import type { Post } from '../../src/payload-types'
import { geoDisplayContent } from '../../src/platform/geo/display-content'
import {
  nextGeoPlanOccurrence,
  currentGeoPlanOccurrence,
  type GeoPlanSchedule,
} from '../../src/platform/geo/plans'

it('localizes GEO upload descriptions without mutating articles or shared media', () => {
  const upload = (alt: string) => ({ type: 'upload', version: 3, value: { id: 3, alt } })
  const content: Post['content'] = {
    root: {
      type: 'root',
      direction: null,
      format: '',
      indent: 0,
      version: 1,
      children: [upload('砖雕'), upload('Carved brick')],
    },
  }
  const result = geoDisplayContent(content, 'en', 'geo-test', 'Screen walls')
  expect(result.root.children).toEqual([upload('Screen walls'), upload('Carved brick')])
  expect(content.root.children[0]).toEqual(upload('砖雕'))
  expect(geoDisplayContent(content, 'zh', 'geo-test', 'Title')).toBe(content)
  expect(geoDisplayContent(content, 'en', 'manual', 'Title')).toBe(content)
})

it('runs the current Shanghai slot once, crosses the year and stops after seven dates', () => {
  const schedule: GeoPlanSchedule = {
    cadence: 'daily',
    timezone: 'Asia/Shanghai',
    intervalDays: 1,
    startDate: '2026-12-27',
    endDate: '2027-01-02',
    selectedSlots: [15],
    timeSlot: '15:00',
  }
  let next = currentGeoPlanOccurrence(schedule, new Date('2026-12-27T07:24:00Z'))
  for (let day = 0; day < 7; day++) {
    expect(next).toEqual(new Date(Date.UTC(2026, 11, 27 + day, 7)))
    next = nextGeoPlanOccurrence(schedule, next!)
  }
  expect(next).toBeNull()
})
