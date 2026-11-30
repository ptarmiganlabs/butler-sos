import path from 'node:path';
import { styleText } from 'node:util';
import { Command, Option } from 'commander';
import { extensions } from '#extensions';
import { applyOptions } from '../extensions/apply.js';
import {
    BUILD_DATE,
    EXTENSIONS_VERSION,
    describeVersion,
    versionStampLine,
} from '../util/version-report.js';
import { serviceArgumentsFrom } from '../windows-service/service-definition.js';
import { runServiceCommand } from '../windows-service/windows-service.js';

/**
 * Initializes command line parameters and parses them.
 *
 * Options a variant build contributes through `#extensions` are added before parsing, so they are
 * parsed, listed by `--help` and validated like core's own. `settings.versionReport` is what
 * `--version` prints: the bare version for a stock build.
 *
 * `--install-service` and `--uninstall-service` are carried out here, like `--help`, and the
 * process exits when they are done: they start nothing of Butler SOS itself.
 *
 * @param {object} settings - The settings object to populate
 * @param {object} [options] - Options, for tests.
 * @param {typeof runServiceCommand} [options.runService] - Runs a service command, and returns
 *     its exit code.
 */
export function initCommandLine(settings, { runService = runServiceCommand } = {}) {
    settings.versionReport = describeVersion({
        name: 'butler-sos',
        version: settings.appVersion,
        variant: extensions?.variant,
        variantVersion: EXTENSIONS_VERSION,
        buildDate: BUILD_DATE,
    });

    const program = new Command();
    program
        .version(settings.versionReport)
        .name('butler-sos')
        .description(
            `Version: ${versionStampLine(settings.versionReport)}

Butler SenseOps Stats ("Butler-SOS") is a tool publishing operational Qlik Sense metrics to InfluxDB, Prometheus, New Relic and other destinations.

User events and log events can be forwarded from Sense to Butler SOS and then acted upon there.
Events can be stored in InfluxDB and sent to New Relic.

Add Grafana for great looking dashboards and you get real-time monitoring of what happens inside a Qlik Sense environment.

More info at https://butler-sos.ptarmiganlabs.com`
        )
        .addHelpText(
            'after',
            `
Configuration File:
  Butler SOS requires a configuration file to run. You must specify one using the -c option.
  
  Example config files are included in the distribution ZIP file, as well as online at:
    https://github.com/ptarmiganlabs/butler-sos/tree/master/src/config
  
  For more information visit: https://butler-sos.ptarmiganlabs.com`
        )
        .option('-c, --configfile <file>', 'path to config file (REQUIRED)')
        .addOption(
            new Option('-l, --loglevel <level>', 'log level').choices([
                'error',
                'warn',
                'info',
                'verbose',
                'debug',
                'silly',
            ])
        )
        .option(
            '--new-relic-account-name  <name...>',
            'New Relic account name. Used within Butler SOS to differentiate between different target New Relic accounts'
        )
        .option('--new-relic-api-key <key...>', 'insert API key to use with New Relic')
        .option('--new-relic-account-id <id...>', 'New Relic account ID')
        .option('--skip-config-verification', 'Disable config file verification', false)
        .addOption(
            new Option(
                '--check-config',
                'check the config file and exit, without starting anything: exit code 0 when it is valid, 1 when it is not'
            )
                .default(false)
                .conflicts('skipConfigVerification')
        )
        .addOption(
            new Option(
                '--on-invalid-config <action>',
                'what to do when the config file is not valid: exit, or wait without starting any service'
            )
                .choices(['exit', 'wait'])
                .default('exit')
        )
        .addOption(
            new Option(
                '--install-service',
                'Windows only: install Butler SOS as a Windows service that runs with the other options given here, and start it. Needs an elevated prompt'
            )
                .default(false)
                .conflicts(['checkConfig', 'uninstallService'])
        )
        .addOption(
            new Option(
                '--uninstall-service',
                'Windows only: stop and remove the Butler SOS Windows service, keeping its logs. Needs an elevated prompt'
            )
                .default(false)
                .conflicts(['checkConfig'])
        )
        .addOption(
            new Option(
                '--service-name <name>',
                'with --install-service or --uninstall-service: the name of the service, so that one server can run several. Letters, digits, "-", "_" and "." (default: butler-sos)'
            ).conflicts(['checkConfig'])
        )
        .addOption(
            new Option(
                '--service-display-name <text>',
                'with --install-service: the name services.msc shows (default: the service name)'
            ).conflicts(['checkConfig', 'uninstallService'])
        )
        .addOption(
            new Option(
                '--service-description <text>',
                'with --install-service: the description services.msc shows'
            ).conflicts(['checkConfig', 'uninstallService'])
        );

    applyOptions(program, extensions);

    // Parse command line params
    program.parse(process.argv);
    settings.options = program.opts();

    const { serviceName, serviceDisplayName, serviceDescription } = settings.options;
    const serviceOptionGiven = [serviceName, serviceDisplayName, serviceDescription].some(
        (value) => value !== undefined
    );
    if (
        serviceOptionGiven &&
        !settings.options.installService &&
        !settings.options.uninstallService
    ) {
        program.error(
            'error: --service-name, --service-display-name and --service-description are only used with --install-service or --uninstall-service',
            { code: 'butler-sos.serviceOptionWithoutCommand' }
        );
    }

    // Check if config file is provided - if not, show help, say what is missing and exit with
    // a failure code, so that restart policies and scripts can tell Butler SOS did not start.
    // Removing the service needs none: it finds the service from its registry entry.
    if (
        !settings.options.uninstallService &&
        (!settings.options.configfile || settings.options.configfile.length === 0)
    ) {
        program.outputHelp({ error: true });
        program.error(formatErrorBlock(missingConfigFileMessage(process.env), process.stderr), {
            code: 'butler-sos.missingConfigFile',
        });
    }

    if (settings.options.installService || settings.options.uninstallService) {
        const { args, refused } = serviceArgumentsFrom(program);
        const configFile = settings.options.configfile
            ? path.resolve(settings.options.configfile)
            : undefined;
        process.exit(
            runService(settings.options.installService ? 'install' : 'uninstall', {
                configFile,
                args,
                refused,
                service: {
                    name: serviceName,
                    displayName: serviceDisplayName,
                    description: serviceDescription,
                },
            })
        );
    }
}

/**
 * Frames an error message with rules above and below, so it stands out at the end of the help
 * text, and shows its first line in bold red.
 *
 * Colour is only used when the stream is a terminal that supports it, as its hasColors() reports
 * (which also honours NO_COLOR, FORCE_COLOR=0 and TERM=dumb), so logs and redirected output stay
 * plain text. The decision is made here rather than left to util.styleText, which colours any
 * stream at all when FORCE_COLOR is set.
 *
 * @param {string} message - The error message; its first line is the headline
 * @param {object} stream - The stream the message will be written to, normally process.stderr
 * @returns {string} The framed message
 */
export function formatErrorBlock(message, stream) {
    const lines = message.split('\n');
    const longestLine = Math.max(...lines.map((line) => line.length));
    const width = Math.min(longestLine, stream.columns || 100);

    const useColour =
        stream.isTTY === true && typeof stream.hasColors === 'function' && stream.hasColors();
    /**
     * Applies a style when colour is used, and returns the text unchanged otherwise.
     *
     * @param {string|string[]} format - util.styleText format(s)
     * @param {string} text - The text to style
     * @returns {string} The text, styled or not
     */
    const style = (format, text) =>
        useColour ? styleText(format, text, { validateStream: false }) : text;

    const rule = style('red', '='.repeat(width));
    const headline = style(['bold', 'red'], lines[0]);

    return ['', rule, headline, ...lines.slice(1), rule].join('\n');
}

/**
 * Builds the error shown when no config file was given on the command line.
 *
 * `npm run butler-sos -c <file>` is an easy mistake to make: npm reads `-c` as its own `--call`
 * option, so neither the option nor the file name reach Butler SOS. npm leaves the value it took
 * in the npm_config_call environment variable, which is used here to explain what happened.
 *
 * @param {object} env - Environment variables, normally process.env
 * @param {string} [platform] - Operating system, as process.platform; decides how the file name
 *   is quoted in the suggested command
 * @returns {string} The error message
 */
export function missingConfigFileMessage(env, platform = process.platform) {
    let message = `Error: No config file specified.
Use -c <file> or --configfile <file> to point Butler SOS at one.`;

    // npm_command is checked too, as `npm exec -c '<command>'` also sets npm_config_call
    if (env.npm_config_call && ['run', 'run-script'].includes(env.npm_command)) {
        const scriptName = env.npm_lifecycle_event || 'butler-sos';
        const fileArgument =
            quoteShellArgument(env.npm_config_call, platform) ?? '<path to the config file>';
        message += `

npm read "-c ${env.npm_config_call}" as one of its own options,
so the config file never reached Butler SOS.
Add -- after the script name to pass options on to Butler SOS:
  npm run ${scriptName} -- -c ${fileArgument}`;
    }

    return message;
}

/**
 * Quotes a command-line argument for a command shown to the user to copy, if it needs quoting.
 *
 * npm keeps a file name without the quotes it was typed with, so `-c "my config.yaml"` reaches
 * us as `my config.yaml`. Shown unquoted, it would be split into two arguments. Single quotes
 * keep everything literal in macOS and Linux shells. Windows' cmd.exe has no single quotes, but
 * double quotes work there and in PowerShell, and Windows file names cannot contain a double
 * quote.
 *
 * A backslash is safe unquoted only on Windows, where it separates folders. macOS and Linux
 * shells treat it as an escape, so `config/qlik\prod.yaml` would arrive as `config/qlikprod.yaml`.
 *
 * On Windows, double quotes do not keep `$` and a backtick literal in PowerShell, nor `%` in
 * cmd.exe, and no quoting works for both. Butler SOS cannot tell which one the user typed in,
 * so for such a name there is no safe way to write the argument.
 *
 * @param {string} value - The argument
 * @param {string} platform - Operating system, as process.platform
 * @returns {string|undefined} The argument, quoted if needed, or undefined if it cannot be
 *   written safely for every shell on this platform
 */
function quoteShellArgument(value, platform) {
    const safeUnquoted = platform === 'win32' ? /^[\w./\\:@+=,-]+$/ : /^[\w./:@+=,-]+$/;
    if (safeUnquoted.test(value)) {
        return value;
    }

    if (platform === 'win32') {
        return /[$%`]/.test(value) ? undefined : `"${value}"`;
    }

    // Close the quotes, add an escaped single quote, and open them again
    const escapedSingleQuote = String.raw`'\''`;
    return `'${value.replaceAll("'", escapedSingleQuote)}'`;
}
