import { UserRole } from './organization';

export interface AuthUser {
  id: string;
  email: string;
  activeOrganizationId: string | null;
  employeeId: string | null;
  role: UserRole;
  permissions: string[];
  isActive: boolean;
}

export interface AuthSession {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

export interface LoginCredentials {
  email: string;
  password: string;
  organizationSlug?: string;
}

export interface TokenPayload {
  sub: string; // user id
  email: string;
  organizationId: string;
  role: UserRole;
  iat: number;
  exp: number;
}

export type BranchScopeMode = 'all' | 'assigned';

export type MembershipStatus = 'invited' | 'active' | 'suspended' | 'revoked';

export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export interface UserProfile {
  id: string;
  firstName: string;
  lastName: string;
  displayName: string | null;
  phone: string | null;
  avatarUrl: string | null;
  preferredLocale: string;
  preferredTimezone: string | null;
  defaultOrganizationId: string | null;
}

export interface OrganizationMembership {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  organizationLogoUrl?: string | null;
  roleCode: UserRole | string;
  roleName: string;
  hierarchyLevel: number;
  branchScopeMode: BranchScopeMode;
  branchIds: string[];
  employeeId: string | null;
  status: MembershipStatus;
  isActive: boolean;
  permissions: string[];
}

export interface AuthContext {
  user: {
    id: string;
    email: string;
    isActive: boolean;
    isPlatformAdmin: boolean;
  };
  profile: UserProfile;
  memberships: OrganizationMembership[];
  activeOrganizationId: string | null;
  activeMembership: OrganizationMembership | null;
  permissions: string[];
}
