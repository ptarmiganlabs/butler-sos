import { describe, expect, test } from '@jest/globals';

import {
    NO_SERVICE_EXIT_CODE,
    expandWindowsVariables,
    imagePathCommand,
    installedServiceFrom,
    isElevatedFromWhoamiGroups,
    programFromImagePath,
} from '../windows-checks.js';

/** `whoami /groups` in an elevated administrator's prompt, as Windows Server 2019 prints it. */
const ELEVATED = `
GROUP INFORMATION
-----------------

Group Name                           Type             SID          Attributes
==================================== ================ ============ ===============================================================
Everyone                             Well-known group S-1-1-0      Mandatory group, Enabled by default, Enabled group
BUILTIN\\Administrators               Alias            S-1-5-32-544 Mandatory group, Enabled by default, Enabled group, Group owner
BUILTIN\\Users                        Alias            S-1-5-32-545 Mandatory group, Enabled by default, Enabled group
NT AUTHORITY\\Authenticated Users     Well-known group S-1-5-11     Mandatory group, Enabled by default, Enabled group
Mandatory Label\\High Mandatory Level Label            S-1-16-12288
`;

/** The same administrator, in a prompt that is not elevated. */
const NOT_ELEVATED = `
Group Name                             Type             SID          Attributes
====================================== ================ ============ ==================================================
Everyone                               Well-known group S-1-1-0      Mandatory group, Enabled by default, Enabled group
BUILTIN\\Administrators                 Alias            S-1-5-32-544 Group used for deny only
BUILTIN\\Users                          Alias            S-1-5-32-545 Mandatory group, Enabled by default, Enabled group
Mandatory Label\\Medium Mandatory Level Label            S-1-16-8192
`;

describe('isElevatedFromWhoamiGroups', () => {
    test('says an elevated prompt is elevated', () => {
        expect(isElevatedFromWhoamiGroups(ELEVATED)).toBe(true);
    });

    test('says a prompt that is not elevated is not, although it lists Administrators', () => {
        expect(isElevatedFromWhoamiGroups(NOT_ELEVATED)).toBe(false);
    });

    test('reads the level by its SID, so a Windows in another language works too', () => {
        expect(
            isElevatedFromWhoamiGroups(
                'Obligatorisk etikett\\Hög obligatorisk nivå  Etikett  S-1-16-12288'
            )
        ).toBe(true);
    });

    test('takes the System level, as a script run as LocalSystem has', () => {
        expect(
            isElevatedFromWhoamiGroups('Mandatory Label\\System Mandatory Level Label S-1-16-16384')
        ).toBe(true);
    });

    test('reads CSV output as well', () => {
        expect(
            isElevatedFromWhoamiGroups(
                '"Mandatory Label\\High Mandatory Level","Label","S-1-16-12288",""'
            )
        ).toBe(true);
    });

    test('says no for no output', () => {
        expect(isElevatedFromWhoamiGroups('')).toBe(false);
        expect(isElevatedFromWhoamiGroups(undefined)).toBe(false);
    });
});

describe('programFromImagePath', () => {
    test('reads the quoted path WinSW writes', () => {
        expect(
            programFromImagePath('"C:\\Butler SOS\\config\\service\\butler-sos-service.exe"')
        ).toBe('C:\\Butler SOS\\config\\service\\butler-sos-service.exe');
    });

    test('reads a quoted path that is followed by arguments', () => {
        expect(programFromImagePath('"C:\\x\\svc.exe" run --flag')).toBe('C:\\x\\svc.exe');
    });

    test('reads an unquoted path up to .exe', () => {
        expect(programFromImagePath('C:\\x\\nssm.exe -service')).toBe('C:\\x\\nssm.exe');
    });

    test('expands environment variables, ignoring their case', () => {
        expect(
            programFromImagePath('%SystemRoot%\\system32\\svchost.exe -k netsvcs', {
                SYSTEMROOT: 'C:\\Windows',
            })
        ).toBe('C:\\Windows\\system32\\svchost.exe');
    });

    test('returns null for an empty value', () => {
        expect(programFromImagePath('')).toBeNull();
        expect(programFromImagePath(undefined)).toBeNull();
    });
});

describe('imagePathCommand', () => {
    const script = Buffer.from(imagePathCommand('butler-sos').args.at(-1), 'base64').toString(
        'utf16le'
    );

    test('reads the service key with PowerShell, so that no console code page is involved', () => {
        expect(imagePathCommand('butler-sos').command).toBe('powershell.exe');
        expect(script).toContain("'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\butler-sos'");
        expect(script).toContain('Get-ItemProperty -LiteralPath $key -Name ImagePath');
    });

    test('says "no service" with its own exit code, and prints the value as base64 of UTF-8', () => {
        expect(script).toContain(`{ exit ${NO_SERVICE_EXIT_CODE} }`);
        expect(script).toContain('[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(');
    });
});

describe('installedServiceFrom', () => {
    test('decodes the value, keeping letters such as Ö that reg query garbled', () => {
        // Seen on qs-2605-cn01: redirected, reg query wrote Ö as 0x99, code page 850.
        const value = '"C:\\Qlik Övervakning\\café\\service\\butler-sos-service.exe"';

        expect(
            installedServiceFrom({
                status: 0,
                stdout: `${Buffer.from(value).toString('base64')}\r\n`,
            })
        ).toEqual({
            state: 'present',
            program: 'C:\\Qlik Övervakning\\café\\service\\butler-sos-service.exe',
        });
    });

    test('says there is no service only for its own exit code', () => {
        expect(installedServiceFrom({ status: NO_SERVICE_EXIT_CODE, stdout: '' })).toEqual({
            state: 'absent',
        });
    });

    test('reports any other failure, rather than taking it for "not installed"', () => {
        expect(
            installedServiceFrom({ status: 1, stdout: '', stderr: 'Access is denied.\r\n' })
        ).toEqual({ state: 'error', problem: 'Access is denied.' });
        expect(installedServiceFrom({ status: 1, stdout: '' })).toEqual({
            state: 'error',
            problem: 'PowerShell exited with code 1',
        });
        expect(installedServiceFrom({ status: null, error: new Error('spawn EPERM') })).toEqual({
            state: 'error',
            problem: 'spawn EPERM',
        });
    });

    test('names an unknown program when the value is empty', () => {
        expect(installedServiceFrom({ status: 0, stdout: '' }).program).toBe(
            '(an unknown program)'
        );
    });
});

describe('expandWindowsVariables', () => {
    test('leaves a variable it does not know as it is', () => {
        expect(expandWindowsVariables('%NOPE%\\x', {})).toBe('%NOPE%\\x');
    });
});
