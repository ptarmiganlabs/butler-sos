import { describe, expect, test } from '@jest/globals';

import {
    expandWindowsVariables,
    imagePathFromRegQuery,
    isElevatedFromWhoamiGroups,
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

describe('imagePathFromRegQuery', () => {
    test('reads the quoted path WinSW writes', () => {
        const output =
            '\r\nHKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Services\\butler-sos\r\n' +
            '    ImagePath    REG_EXPAND_SZ    "C:\\Butler SOS\\config\\service\\butler-sos-service.exe"\r\n\r\n';

        expect(imagePathFromRegQuery(output)).toBe(
            'C:\\Butler SOS\\config\\service\\butler-sos-service.exe'
        );
    });

    test('reads a quoted path that is followed by arguments', () => {
        const output = '    ImagePath    REG_SZ    "C:\\x\\svc.exe" run --flag\r\n';

        expect(imagePathFromRegQuery(output)).toBe('C:\\x\\svc.exe');
    });

    test('reads an unquoted path up to .exe', () => {
        const output = '    ImagePath    REG_EXPAND_SZ    C:\\x\\nssm.exe -service\r\n';

        expect(imagePathFromRegQuery(output)).toBe('C:\\x\\nssm.exe');
    });

    test('expands environment variables, ignoring their case', () => {
        const output =
            '    ImagePath    REG_EXPAND_SZ    %SystemRoot%\\system32\\svchost.exe -k netsvcs\r\n';

        expect(imagePathFromRegQuery(output, { SYSTEMROOT: 'C:\\Windows' })).toBe(
            'C:\\Windows\\system32\\svchost.exe'
        );
    });

    test('returns null when there is no ImagePath', () => {
        expect(
            imagePathFromRegQuery(
                'ERROR: The system was unable to find the specified registry key or value.'
            )
        ).toBeNull();
        expect(imagePathFromRegQuery('')).toBeNull();
    });
});

describe('expandWindowsVariables', () => {
    test('leaves a variable it does not know as it is', () => {
        expect(expandWindowsVariables('%NOPE%\\x', {})).toBe('%NOPE%\\x');
    });
});
