# Stage 1: Build
#
# Both base images are pinned by tag and digest. Their tags are republished, so a bare tag means
# two builds of the same commit can produce different images, and a regressed or compromised base
# ships without any change here to explain it. Dependabot's docker ecosystem keeps both current —
# see .github/dependabot.yml.
#
# The tags are exact: a Node.js release and a dated Debian build, not rolling tags such as
# 24-bookworm-slim. Dependabot then offers every update as a change of tag. On a rolling tag it
# could only offer a new digest for the same tag, which it holds back while the tag keeps being
# republished and can suppress altogether.
FROM node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS build

WORKDIR /nodeapp

# Install app dependencies
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

# Stage 2: Runtime
#
# Plain Debian, with only the Node.js binary, its license and the official image's entrypoint
# copied in from the build stage. The Node.js image also carries npm, npx, corepack and yarn,
# which Butler SOS never runs: its dependencies are installed above, and CMD and HEALTHCHECK call
# node directly. Deleting them from a Node.js-based runtime stage would only hide them, because
# their files stay in the base image's layers underneath; starting from Debian keeps them out of
# the image.
#
# The Node.js binary needs only Debian's C and C++ runtime libraries (libc6, libstdc++6 and
# libgcc-s1), which every slim image has. Keep both stages on the same Debian release, bookworm.
FROM debian:bookworm-20261104-slim@sha256:734a72b3d6142a71993b4bc580ca01d8ca687f77a2c422d96a961d3376b179bc

# Add metadata about the image
LABEL maintainer="Göran Sander mountaindude@ptarmiganlabs.com"
LABEL description="Real-time operational metrics for Qlik Sense Enterprise on Windows."

# Set environment to production
ENV NODE_ENV=production

# The same user as the official Node.js image, with the same uid and gid, so that files Butler SOS
# writes to mounted volumes keep their ownership across the change of base image.
RUN groupadd --gid 1000 node \
    && useradd --uid 1000 --gid node --shell /bin/bash --create-home node

COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build /usr/local/bin/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
# The license terms and copyright notices of Node.js and the components it bundles, which
# redistributing the binary requires and which THIRD-PARTY-NOTICES.md does not repeat. Same path
# as in the Node.js image.
COPY --from=build /usr/local/LICENSE /usr/local/LICENSE

WORKDIR /nodeapp

# Copy only necessary files from build stage
COPY --from=build --chown=node:node /nodeapp/node_modules ./node_modules
COPY --chown=node:node . .

# The default log folder and crash dump folder, owned by the user Butler SOS runs as. /nodeapp
# itself belongs to root, so Butler SOS could not create them, and stopped at startup unless a
# volume was mounted at /nodeapp/log. A volume mounted at either path still replaces the folder.
RUN mkdir -p /nodeapp/log /nodeapp/crash_dumps \
    && chown node:node /nodeapp/log /nodeapp/crash_dumps

# Use the non-root user created above
USER node

# Set up Docker healthcheck
HEALTHCHECK --interval=12s --timeout=12s --start-period=30s CMD ["node", "src/docker-healthcheck.js"]

# The official Node.js image's entrypoint, kept so that commands behave as they did on that image:
# a command that starts with an option, such as `--version`, is run with node.
ENTRYPOINT ["docker-entrypoint.sh"]

CMD ["node", "src/butler-sos.js"]
