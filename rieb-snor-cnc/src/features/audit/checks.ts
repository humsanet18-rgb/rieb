import { dataChecks } from './checks/data';
import { exportChecks } from './checks/export';
import { healthChecks } from './checks/health';
import { khmerChecks } from './checks/khmer';
import { securityChecks } from './checks/security';
import { uiChecks } from './checks/ui';
import type { CheckDef } from './types';

/** Every check the system audit runs, in the order the dashboard lists them. */
export const CHECKS: CheckDef[] = [...healthChecks, ...dataChecks, ...khmerChecks, ...exportChecks, ...securityChecks, ...uiChecks];
