import { describe, expect, it } from 'vitest'
import { canReadSocialSection } from '../../src/platform/social/read-access'
describe('社媒只读权限',() => {
  it('只读角色仅可查询记录、处理历史和记录筛选名称',() => {
    for (const section of ['records','history','record-plans'])
      expect(canReadSocialSection(['viewer'],section)).toBe(true)
    for (const section of ['accounts','assets','clips','plans','meta-options',null])
      expect(canReadSocialSection(['viewer'],section)).toBe(false)
  })
  it('销售无入口，编辑可查看运营数据',() => {
    expect(canReadSocialSection(['sales'],'records')).toBe(false)
    expect(canReadSocialSection(['editor'],'accounts')).toBe(true)
  })
})
