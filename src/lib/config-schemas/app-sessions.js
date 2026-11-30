import { hostnamePattern } from '../host-utils.js';
import { intervalSetting } from './timer-settings.js';

// Application and user session configuration for Butler-SOS
// This module contains schema definitions for:
// - App names extraction from Qlik Sense
// - User session monitoring and tracking
// These configurations control how Butler-SOS gathers information about applications and user sessions

export const appSessionsSchema = {
    appNames: {
        type: 'object',
        properties: {
            enableAppNameExtract: { type: 'boolean' },
            extractInterval: intervalSetting(),
            hostIP: {
                type: 'string',
                anyOf: [
                    { format: 'ipv4' },
                    {
                        pattern: hostnamePattern.source,
                        // Says in words what the pattern means, for the config error messages.
                        description: 'a host name',
                    },
                ],
            },
        },
        required: ['enableAppNameExtract', 'extractInterval', 'hostIP'],
        additionalProperties: false,
    },
    userSessions: {
        type: 'object',
        properties: {
            enableSessionExtract: { type: 'boolean' },
            pollingInterval: intervalSetting(),
            excludeUser: {
                type: ['array', 'null'],
                items: {
                    type: 'object',
                    properties: {
                        directory: { type: 'string' },
                        userId: { type: 'string' },
                    },
                    required: ['directory', 'userId'],
                    additionalProperties: false,
                },
            },
        },
        required: ['enableSessionExtract', 'pollingInterval', 'excludeUser'],
        additionalProperties: false,
    },
};
