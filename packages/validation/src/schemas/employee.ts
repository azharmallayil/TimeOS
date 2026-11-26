import { z } from 'zod';

export const createEmployeeSchema = z.object({
  employeeCode: z.string().min(1).max(50).trim(),
  firstName: z.string().min(1).max(100).trim(),
  lastName: z.string().min(1).max(100).trim(),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(20).optional().nullable(),
  departmentId: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  locationId: z.string().uuid().optional().nullable(),
  costCenterId: z.string().uuid().optional().nullable(),
  positionTitle: z.string().max(200).optional().nullable(),
  managerId: z.string().uuid().optional().nullable(),
  timezone: z.string().max(64).optional().nullable(),
  hireDate: z.coerce.date(),
});

export const updateEmployeeSchema = createEmployeeSchema.partial().extend({
  status: z.enum(['active', 'inactive', 'suspended', 'terminated', 'on_probation']).optional(),
  terminationDate: z.coerce.date().optional().nullable(),
});

export const createDepartmentSchema = z.object({
  name: z.string().min(1).max(200).trim(),
  code: z.string().min(1).max(50).trim(),
  parentId: z.string().uuid().optional().nullable(),
  managerId: z.string().uuid().optional().nullable(),
});

export const createBranchSchema = z.object({
  name: z.string().min(1).max(200).trim(),
  code: z.string().min(1).max(50).trim(),
  address: z.string().max(500).optional().nullable(),
  city: z.string().max(100).optional().nullable(),
  country: z.string().max(100).optional().nullable(),
  timezone: z.string().min(1).default('UTC'),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  isHeadquarters: z.boolean().optional(),
});

export const createLocationSchema = z.object({
  branchId: z.string().uuid('Branch is required'),
  name: z.string().min(1).max(200).trim(),
  code: z.string().min(1).max(50).trim(),
  address: z.string().max(500).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  geofenceRadiusMeters: z.number().int().min(10).max(50000).optional().nullable(),
});

export const createCostCenterSchema = z.object({
  name: z.string().min(1).max(200).trim(),
  code: z.string().min(1).max(50).trim(),
  description: z.string().max(500).optional().nullable(),
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;
export type CreateBranchInput = z.infer<typeof createBranchSchema>;
export type CreateLocationInput = z.infer<typeof createLocationSchema>;
export type CreateCostCenterInput = z.infer<typeof createCostCenterSchema>;
