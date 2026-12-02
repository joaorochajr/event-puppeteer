import { t, type Static } from 'elysia';

export const UserRoleSchema = t.Union([
  t.Literal('Superadmin'),
  t.Literal('Admin'),
  t.Literal('Moderator'),
  t.Literal('Member')
]);

export type UserRole = Static<typeof UserRoleSchema>;

// Roles scoped to an Organization; Superadmin is system-wide
export const OrgRoleSchema = t.Union([
  t.Literal('Admin'),
  t.Literal('Moderator'),
  t.Literal('Member')
]);

const userFields = {
  id: t.String(),
  firstName: t.String(),
  lastName: t.String(),
  normalizedName: t.String(),
  email: t.String({ format: 'email' }),
  isShadowBanned: t.Boolean()
};

// Discriminated by role: a Superadmin has no Organization, every other User has exactly one.
// The database enforces the same rule (user_role_organization check).
export const UserSchema = t.Union([
  t.Object({ ...userFields, role: t.Literal('Superadmin') }),
  t.Object({ ...userFields, role: OrgRoleSchema, organizationId: t.String() })
]);

export type User = Static<typeof UserSchema>;

export function organizationOf(user: User): string | undefined {
  return user.role === 'Superadmin' ? undefined : user.organizationId;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type NewUser = DistributiveOmit<User, 'id'>;

// Changing role to Superadmin drops the Organization (enforced by the repository)
export type UserUpdate = Partial<{
  firstName: string;
  lastName: string;
  normalizedName: string;
  role: UserRole;
  organizationId: string;
  isShadowBanned: boolean;
}>;

export const RegisterBody = t.Object({
  firstName: t.String(),
  lastName: t.String(),
  email: t.String({ format: 'email' }),
  password: t.String({ minLength: 8, description: 'At least 8 characters' })
});
export type RegisterInput = Static<typeof RegisterBody>;

export const ResendVerificationBody = t.Object({
  email: t.String({ format: 'email' })
});
export type ResendVerificationInput = Static<typeof ResendVerificationBody>;

export const VerifyEmailBody = t.Object({
  token: t.String({ minLength: 1, description: 'Token from the emailed verification link' })
});
export type VerifyEmailInput = Static<typeof VerifyEmailBody>;

export const RequestPasswordResetBody = t.Object({
  email: t.String({ format: 'email' })
});
export type RequestPasswordResetInput = Static<typeof RequestPasswordResetBody>;

export const ResetPasswordBody = t.Object({
  token: t.String({ minLength: 1, description: 'Token from the emailed reset link' }),
  password: t.String({ minLength: 8, description: 'At least 8 characters' })
});
export type ResetPasswordInput = Static<typeof ResetPasswordBody>;

export const LoginBody = t.Object({
  email: t.String({ format: 'email' }),
  password: t.String()
});
export type LoginInput = Static<typeof LoginBody>;

export const ChangeRoleBody = t.Object({
  role: UserRoleSchema
});
export type ChangeRoleInput = Static<typeof ChangeRoleBody>;

/** What the system-wide user listing adds to a User: the account's state as better-auth keeps it. */
const accountFields = {
  emailVerified: t.Boolean({ description: 'Whether the User confirmed their email address' }),
  /** ISO 8601. */
  createdAt: t.String({ format: 'date-time', description: 'When the account was created' }),
  /** ISO 8601, kept to the hour; null until the first authenticated request. */
  lastSeenAt: t.Union([t.String({ format: 'date-time' }), t.Null()], { description: 'Last authenticated request, accurate to one hour; null when the User never made one' })
};

/** One row of the system-wide user listing (`GET /users`). */
export const UserAccountSchema = t.Union([
  t.Object({ ...userFields, ...accountFields, role: t.Literal('Superadmin') }),
  t.Object({ ...userFields, ...accountFields, role: OrgRoleSchema, organizationId: t.String() })
]);
export type UserAccount = Static<typeof UserAccountSchema>;

/** Largest page `GET /users` answers. */
export const MAX_USERS_PAGE_SIZE = 100;

export const ListUsersQuery = t.Object({
  page: t.Numeric({ minimum: 1, multipleOf: 1, description: 'Page number, from 1' }),
  pageSize: t.Numeric({ minimum: 1, maximum: MAX_USERS_PAGE_SIZE, multipleOf: 1, description: `Users per page, at most ${MAX_USERS_PAGE_SIZE}` }),
  search: t.Optional(t.String({ description: 'Part of the name (accents and case ignored) or of the email' })),
  role: t.Optional(UserRoleSchema)
});
export type ListUsersInput = Static<typeof ListUsersQuery>;

/** A page of the system-wide user listing. */
export const UserAccountPageSchema = t.Object({
  items: t.Array(UserAccountSchema),
  /** How many Users match the filters, across every page. */
  total: t.Integer({ minimum: 0 }),
  page: t.Integer({ minimum: 1 }),
  pageSize: t.Integer({ minimum: 1 })
});
export type UserAccountPage = Static<typeof UserAccountPageSchema>;
