// Who is holding the shop's phone: the Owner or Staff. A plain switch on one shared phone, no PIN.
// Anyone bills, notes misses, takes stock in and adds to orders; sending an order and paying a supplier are the Owner's.
export type Role = 'owner' | 'staff';
export type OwnerAction = 'order.send' | 'supplier.pay';
const OWNER_ONLY = new Set<OwnerAction>(['order.send', 'supplier.pay']);
export const canDo = (role: Role, action: OwnerAction): boolean => role === 'owner' || !OWNER_ONLY.has(action);
