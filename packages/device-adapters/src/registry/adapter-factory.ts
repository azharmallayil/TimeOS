import { DeviceProtocol, ValidationError } from '@timeos/shared';
import { TcpSiteConnectorAdapter } from '../adapters/tcp-site-connector.adapter';
import { ZktecoAdmsAdapter } from '../adapters/zkteco-adms.adapter';
import type { IDeviceProtocolAdapter } from '../types';

const zktecoAdms = new ZktecoAdmsAdapter();
const tcpConnector = new TcpSiteConnectorAdapter();

export function getDeviceProtocolAdapter(protocol: DeviceProtocol): IDeviceProtocolAdapter {
  switch (protocol) {
    case DeviceProtocol.ADMS_PUSH:
      return zktecoAdms;
    case DeviceProtocol.TCP_CONNECTOR:
      return tcpConnector;
    default:
      throw new ValidationError(`Unsupported gateway protocol adapter: ${protocol}`);
  }
}
