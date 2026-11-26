import { Logger } from './logger';

describe('Worker Logger', () => {
  it('outputs structured JSON for info, warn, and error', () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const logger = new Logger('TestContext');
    logger.info('started', { jobId: '123' });
    logger.warn('retrying');
    logger.error('failed', new Error('boom'));

    expect(logSpy).toHaveBeenCalledTimes(1);
    const infoPayload = JSON.parse(logSpy.mock.calls[0][0] as string);
    expect(infoPayload.level).toBe('info');
    expect(infoPayload.context).toBe('TestContext');
    expect(infoPayload.jobId).toBe('123');

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const errPayload = JSON.parse(errorSpy.mock.calls[0][0] as string);
    expect(errPayload.error).toBe('boom');

    logSpy.mockRestore();
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });
});
