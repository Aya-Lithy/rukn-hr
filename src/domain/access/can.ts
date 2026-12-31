/** Who may do what. Every page, action and query asks here, so the answer lives in one place. */
export const roles = ['admin', 'manager', 'employee'] as const;
export type Role = (typeof roles)[number];

export interface Actor {
  role: Role;
  employeeId: string | null;
}

/** The person that an action is about. */
export interface Subject {
  employeeId: string;
  managerId: string | null;
}

export type Action =
  | 'people.edit'
  | 'person.private'
  | 'person.balance'
  | 'pay.read'
  | 'pay.run'
  | 'leave.ask'
  | 'leave.decide'
  | 'leave.adjust'
  | 'deadlines.read'
  | 'history.read'
  | 'company.edit';

const isSelf = (actor: Actor, subject?: Subject): boolean =>
  subject !== undefined && actor.employeeId !== null && actor.employeeId === subject.employeeId;
const isManagerOf = (actor: Actor, subject?: Subject): boolean =>
  subject !== undefined &&
  actor.role === 'manager' &&
  actor.employeeId !== null &&
  actor.employeeId === subject.managerId;

export function can(actor: Actor, action: Action, subject?: Subject): boolean {
  switch (action) {
    // A salary or an ID number: the person and HR. Not even the direct manager.
    case 'person.private':
    case 'pay.read':
      return actor.role === 'admin' || isSelf(actor, subject);
    case 'person.balance':
      return actor.role === 'admin' || isSelf(actor, subject) || isManagerOf(actor, subject);
    // HR may ask on behalf of someone who has no account.
    case 'leave.ask':
      return actor.role === 'admin' || isSelf(actor, subject);
    // Nobody answers their own request, HR included.
    case 'leave.decide':
      return !isSelf(actor, subject) && (actor.role === 'admin' || isManagerOf(actor, subject));
    case 'people.edit':
    case 'pay.run':
    case 'leave.adjust':
    case 'deadlines.read':
    case 'history.read':
    case 'company.edit':
      return actor.role === 'admin';
  }
}
