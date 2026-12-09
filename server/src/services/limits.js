import { PLANS } from '../config.js';
import { Customer, User } from '../models/index.js';
import { HttpError } from '../utils/http.js';

export const planOf = (tenant) => PLANS[tenant.plan] || PLANS.free;

export async function assertCanAddCustomer(tenant) {
  const plan = planOf(tenant);
  if (plan.customers == null) return;
  const count = await Customer.countDocuments({ tenantId: tenant._id });
  if (count >= plan.customers) {
    throw new HttpError(
      403,
      `Your ${plan.name} plan allows ${plan.customers} customers. Upgrade on the Subscription page to add more.`,
    );
  }
}

export async function assertCanAddStaff(tenant) {
  const plan = planOf(tenant);
  if (plan.staff == null) return;
  const count = await User.countDocuments({ tenantId: tenant._id, role: 'staff' });
  if (count >= plan.staff) {
    throw new HttpError(403, `Your ${plan.name} plan allows ${plan.staff} staff login(s). Upgrade to add more.`);
  }
}

export function tenantView(tenant) {
  const t = tenant.toObject ? tenant.toObject() : tenant;
  delete t.__v;
  return { ...t, limits: planOf(tenant) };
}
