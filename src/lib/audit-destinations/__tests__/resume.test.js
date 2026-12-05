import { describe, expect, jest, test } from '@jest/globals';
import path from 'path';

const resumeAuditParquetDestination = jest.fn();
const resumeAuditQvdDestination = jest.fn();

jest.unstable_mockModule(path.resolve('src/globals.js'), () => ({ default: {} }));
jest.unstable_mockModule('../influxdb/index.js', () => ({ writeAuditEventToInfluxdb: jest.fn() }));
jest.unstable_mockModule('../influxdb/buffer.js', () => ({ stopAuditInfluxBuffer: jest.fn() }));
jest.unstable_mockModule('../influxdb/shared/client.js', () => ({
    closeAuditInfluxClient: jest.fn(),
}));
jest.unstable_mockModule('../json/index.js', () => ({ writeAuditEventToJson: jest.fn() }));
jest.unstable_mockModule('../parquet/index.js', () => ({
    resumeAuditParquetDestination,
    stopAuditParquetDestination: jest.fn(),
    writeAuditEventToParquet: jest.fn(),
}));
jest.unstable_mockModule('../qvd/index.js', () => ({
    resumeAuditQvdDestination,
    stopAuditQvdDestination: jest.fn(),
    writeAuditEventToQvd: jest.fn(),
}));

const { resumeAuditDestinations } = await import('../index.js');

describe('resumeAuditDestinations', () => {
    test('lets both file destinations take events again after their stop', () => {
        resumeAuditDestinations();

        expect(resumeAuditParquetDestination).toHaveBeenCalledTimes(1);
        expect(resumeAuditQvdDestination).toHaveBeenCalledTimes(1);
    });
});
