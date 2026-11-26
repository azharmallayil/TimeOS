import { SupabaseAttendanceStore } from '@timeos/attendance-engine';
import type { AttendanceWorkerRepository } from './attendance-repository';

export class SupabaseAttendanceRepository
  extends SupabaseAttendanceStore
  implements AttendanceWorkerRepository {}
