// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { userHasRole, assignedTenants } from '@/access/roles'
import { isCustomer, isSuper } from '@/platform/commercial/rules'
describe('commercial role isolation', () => {
  const customer={id:12,name:'customer',roles:['customer'],tenants:[{tenant:41}]}
  it('allows content permissions but rejects platform permissions',()=>{
    expect(userHasRole(customer,['customer'])).toBe(true)
    expect(userHasRole(customer,['super-admin','site-admin'])).toBe(false)
    expect(isCustomer(customer)).toBe(true)
    expect(isSuper(customer)).toBe(false)
  })
  it('rejects mixed customer and privileged roles',()=>{
    const mixed={...customer,roles:['customer','super-admin']}
    expect(userHasRole(mixed,['super-admin','customer'])).toBe(false)
    expect(isSuper(mixed)).toBe(false)
  })
  it('limits assigned companies and preserves legacy internal roles',async()=>{
    const result=await assignedTenants({req:{user:customer}} as any)
    expect(result).toEqual({and:[{id:{in:[41]}},{slug:{not_in:['huadong-fasteners']}}]})
    expect(userHasRole({roles:['editor']},['editor'])).toBe(true)
    expect(await assignedTenants({req:{user:{...customer,tenants:[]}}} as any)).toBe(false)
  })
})
