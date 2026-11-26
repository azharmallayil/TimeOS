export enum EmployeeStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  SUSPENDED = 'suspended',
  TERMINATED = 'terminated',
  ON_PROBATION = 'on_probation',
}

export interface Employee {
  id: string;
  organizationId: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  status: EmployeeStatus;
  departmentId: string | null;
  branchId: string | null;
  locationId: string | null;
  costCenterId: string | null;
  positionTitle: string | null;
  managerId: string | null;
  timezone: string | null;
  hireDate: Date;
  terminationDate: Date | null;
  userId: string | null;
  isActive?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Department {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  parentId: string | null;
  managerId: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Branch {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  address: string | null;
  city: string | null;
  country: string | null;
  timezone: string;
  latitude: number | null;
  longitude: number | null;
  isHeadquarters?: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Location {
  id: string;
  organizationId: string;
  branchId: string;
  name: string;
  code: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  geofenceRadiusMeters: number | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
