import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TypedSupabaseClient } from '@timeos/database';
import type { AuthContext } from '@timeos/shared';
import { paginationSchema } from '@timeos/validation';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { UserSupabase } from '../auth/decorators/user-supabase.decorator';
import { OrganizationGuard } from '../auth/guards/organization.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { DevicesService, type RawTransactionsQuery } from './devices.service';

const rawTxQuerySchema = paginationSchema.extend({
  deviceId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  q: z.string().max(100).optional(),
});

@ApiTags('Raw Attendance Stream')
@ApiBearerAuth()
@Controller('attendance')
@UseGuards(SupabaseAuthGuard, OrganizationGuard, PermissionsGuard)
export class AttendanceFeedController {
  constructor(private readonly devicesService: DevicesService) {}

  @Get('raw-transactions')
  @RequirePermissions('attendance.read')
  @ApiOperation({ summary: 'List immutable device raw attendance events for active organization' })
  listRawTransactions(
    @UserSupabase() supabase: TypedSupabaseClient,
    @CurrentUser() authContext: AuthContext,
    @Query(new ZodValidationPipe(rawTxQuerySchema)) query: RawTransactionsQuery,
  ) {
    return this.devicesService.listRawTransactions(supabase, authContext, query);
  }
}
