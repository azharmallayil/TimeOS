import { DeviceProtocol, DeviceType } from '@timeos/shared';

export interface DocumentedDeviceModelSpec {
  vendor: string;
  modelCode: string;
  displayName: string;
  deviceType: DeviceType;
  supportedProtocols: DeviceProtocol[];
  pushVersion: string | null;
  maxUsers: number | null;
  maxLogs: number | null;
  supportsPhoto: boolean;
  supportsBiometricSync: boolean;
  limitations: string;
}

export const DOCUMENTED_DEVICE_MODELS: DocumentedDeviceModelSpec[] = [
  {
    vendor: 'ZKTeco',
    modelCode: 'SpeedFace-V5L',
    displayName: 'ZKTeco SpeedFace V5L',
    deviceType: DeviceType.MULTI_BIOMETRIC,
    supportedProtocols: [DeviceProtocol.ADMS_PUSH],
    pushVersion: '3.1.2',
    maxUsers: 6000,
    maxLogs: 200000,
    supportsPhoto: true,
    supportsBiometricSync: false,
    limitations:
      'ADMS PUSH primary; biometric template sync intentionally disabled until device-specific permission review',
  },
  {
    vendor: 'ZKTeco',
    modelCode: 'SpeedFace-H5L',
    displayName: 'ZKTeco SpeedFace H5L',
    deviceType: DeviceType.MULTI_BIOMETRIC,
    supportedProtocols: [DeviceProtocol.ADMS_PUSH],
    pushVersion: '3.1.2',
    maxUsers: 6000,
    maxLogs: 200000,
    supportsPhoto: true,
    supportsBiometricSync: false,
    limitations: 'ADMS PUSH primary; supports real-time ATTLOG and USERINFO metadata sync',
  },
  {
    vendor: 'ZKTeco',
    modelCode: 'ProFace-X',
    displayName: 'ZKTeco ProFace X',
    deviceType: DeviceType.FACE,
    supportedProtocols: [DeviceProtocol.ADMS_PUSH],
    pushVersion: '3.1.2',
    maxUsers: 30000,
    maxLogs: 1000000,
    supportsPhoto: true,
    supportsBiometricSync: false,
    limitations: 'Requires HTTPS ADMS endpoint via Nginx TLS 1.2+ proxy',
  },
  {
    vendor: 'ZKTeco',
    modelCode: 'uFace800',
    displayName: 'ZKTeco uFace 800 Plus',
    deviceType: DeviceType.MULTI_BIOMETRIC,
    supportedProtocols: [DeviceProtocol.ADMS_PUSH, DeviceProtocol.TCP_CONNECTOR],
    pushVersion: '2.4.1',
    maxUsers: 3000,
    maxLogs: 100000,
    supportsPhoto: false,
    supportsBiometricSync: false,
    limitations: 'PUSH 2.4 firmware; legacy HTTP devices should connect over site VPN/connector',
  },
  {
    vendor: 'ZKTeco',
    modelCode: 'MB460',
    displayName: 'ZKTeco MB460',
    deviceType: DeviceType.MULTI_BIOMETRIC,
    supportedProtocols: [DeviceProtocol.ADMS_PUSH, DeviceProtocol.TCP_CONNECTOR],
    pushVersion: '2.4.1',
    maxUsers: 1500,
    maxLogs: 100000,
    supportsPhoto: false,
    supportsBiometricSync: false,
    limitations: 'Use outbound TCP site connector if ADMS firmware module is disabled',
  },
  {
    vendor: 'ZKTeco',
    modelCode: 'iClock680',
    displayName: 'ZKTeco iClock680',
    deviceType: DeviceType.FINGERPRINT,
    supportedProtocols: [DeviceProtocol.ADMS_PUSH, DeviceProtocol.TCP_CONNECTOR],
    pushVersion: '2.4.1',
    maxUsers: 8000,
    maxLogs: 200000,
    supportsPhoto: false,
    supportsBiometricSync: false,
    limitations: 'Standard iClock ATTLOG tab-delimited push and getrequest polling',
  },
  {
    vendor: 'ZKTeco',
    modelCode: 'F22',
    displayName: 'ZKTeco F22',
    deviceType: DeviceType.FINGERPRINT,
    supportedProtocols: [DeviceProtocol.ADMS_PUSH, DeviceProtocol.TCP_CONNECTOR],
    pushVersion: '2.4.1',
    maxUsers: 3000,
    maxLogs: 50000,
    supportsPhoto: false,
    supportsBiometricSync: false,
    limitations: 'TCP 4370 supported strictly via outbound site connector (never exposed publicly)',
  },
  {
    vendor: 'TimeOS',
    modelCode: 'Mobile-PWA',
    displayName: 'TimeOS Mobile PWA Check-In',
    deviceType: DeviceType.MOBILE,
    supportedProtocols: [DeviceProtocol.MOBILE_SDK],
    pushVersion: null,
    maxUsers: null,
    maxLogs: null,
    supportsPhoto: true,
    supportsBiometricSync: false,
    limitations: 'Browser/PWA mobile clock-in endpoint enabled in Phase 6',
  },
];
