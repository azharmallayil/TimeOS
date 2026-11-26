import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TypedSupabaseClient } from '@timeos/database';
import { DeviceProtocol, DeviceStatus, type AuthContext } from '@timeos/shared';
import {
  createDeviceCommandSchema,
  paginationSchema,
  registerDeviceSchema,
  rotateDeviceCredentialSchema,
  syncEmployeesToDeviceSchema,
  updateDeviceSchema,
  type CreateDeviceCommandInput,
  type RegisterDeviceInput,
  type RotateDeviceCredentialInput,
  type SyncEmployeesToDeviceInput,
  type UpdateDeviceInput,
} from '@timeos/validation';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { UserSupabase } from '../auth/decorators/user-supabase.decorator';
import { OrganizationGuard } from '../auth/guards/organization.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { type DeviceListQuery, DevicesService } from './devices.service';

const deviceListQuerySchema = paginationSchema.extend({
  q: z.string().max(100).optional(),
  protocol: z.nativeEnum(DeviceProtocol).optional(),
  branchId: z.string().uuid().optional(),
  status: z.nativeEnum(DeviceStatus).optional(),
});

@ApiTags('Devices')
@ApiBearerAuth()
@Controller('devices')
@UseGuards(SupabaseAuthGuard, OrganizationGuard, PermissionsGuard)
export class DevicesController {
  constructor(private readonly devicesService: DevicesService) {}

  @Get('models')
  @ApiOperation({ summary: 'List supported biometric device models and compatibility limitations' })
  listModels(@UserSupabase() supabase: TypedSupabaseClient) {
    return this.devicesService.listModels(supabase);
  }

  @Get()
  @RequirePermissions('devices.read')
  @ApiOperation({ summary: 'List biometric terminals scoped to active organization and branch' })
  listDevices(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query(new ZodValidationPipe(deviceListQuerySchema)) query: DeviceListQuery,
  ) {
    return this.devicesService.listDevices(supabase, authContext, query);
  }

  @Get(':id')
  @RequirePermissions('devices.read')
  @ApiOperation({ summary: 'Get single terminal and credential summary metadata' })
  getDevice(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.devicesService.getDevice(supabase, authContext, id);
  }

  @Post()
  @RequirePermissions('devices.manage')
  @ApiOperation({ summary: 'Register biometric device and issue initial per-device secret' })
  registerDevice(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Body(new ZodValidationPipe(registerDeviceSchema)) body: RegisterDeviceInput,
  ) {
    return this.devicesService.registerDevice(supabase, authContext, body);
  }

  @Patch(':id')
  @RequirePermissions('devices.manage')
  @ApiOperation({ summary: 'Update registered biometric terminal configuration' })
  updateDevice(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateDeviceSchema)) body: UpdateDeviceInput,
  ) {
    return this.devicesService.updateDevice(supabase, authContext, id, body);
  }

  @Post(':id/credentials/rotate')
  @RequirePermissions('devices.manage')
  @ApiOperation({ summary: 'Rotate active device credential and return new secret once' })
  rotateCredential(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(rotateDeviceCredentialSchema)) body: RotateDeviceCredentialInput,
  ) {
    return this.devicesService.rotateCredential(supabase, authContext, id, body);
  }

  @Get(':id/heartbeats')
  @RequirePermissions('devices.read')
  @ApiOperation({ summary: 'List recent terminal heartbeats' })
  listHeartbeats(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.devicesService.listHeartbeats(supabase, authContext, id);
  }

  @Get(':id/sync-logs')
  @RequirePermissions('devices.read')
  @ApiOperation({ summary: 'List communication and security rejection logs for terminal' })
  listSyncLogs(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.devicesService.listSyncLogs(supabase, authContext, id);
  }

  @Get(':id/commands')
  @RequirePermissions('devices.read')
  @ApiOperation({ summary: 'List outbound command queue and acknowledgements for terminal' })
  listCommands(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
  ) {
    return this.devicesService.listCommands(supabase, authContext, id);
  }

  @Post(':id/commands')
  @RequirePermissions('devices.manage')
  @ApiOperation({ summary: 'Queue documented ADMS command (biometric templates blocked)' })
  queueCommand(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createDeviceCommandSchema)) body: CreateDeviceCommandInput,
  ) {
    return this.devicesService.queueCommand(supabase, authContext, id, body);
  }

  @Post(':id/sync-employees')
  @RequirePermissions('devices.manage')
  @ApiOperation({ summary: 'Queue documented employee profile sync commands to device' })
  syncEmployees(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(syncEmployeesToDeviceSchema)) body: SyncEmployeesToDeviceInput,
  ) {
    return this.devicesService.syncEmployeesToDevice(supabase, authContext, id, body);
  }
}
