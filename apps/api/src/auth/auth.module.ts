import { Global, Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { OrganizationGuard } from './guards/organization.guard';
import { PermissionsGuard } from './guards/permissions.guard';
import { SupabaseAuthGuard } from './guards/supabase-auth.guard';

@Global()
@Module({
  controllers: [AuthController],
  providers: [AuthService, SupabaseAuthGuard, OrganizationGuard, PermissionsGuard],
  exports: [AuthService, SupabaseAuthGuard, OrganizationGuard, PermissionsGuard],
})
export class AuthModule {}
