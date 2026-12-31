# Builds the training portal as a Docker image. The image holds code only. The database,
# backups and settings stay on the server, so an image can be replaced without losing data.
# The steps are in Installation.md.

FROM node:24-trixie-slim AS packages
WORKDIR /opt/palc
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# The same Ubuntu version and packages as the installation without Docker, so PowerPoint
# files are converted in the same way. The DejaVu fonts are needed: without them, the text
# read from slides that use a font missing here has spaces inside its words.
FROM ubuntu:24.04
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libreoffice-impress python3-fitz \
        fonts-dejavu-core fonts-liberation fonts-crosextra-carlito \
    && rm -rf /var/lib/apt/lists/*
COPY --from=packages /usr/local/bin/node /usr/local/bin/node

# A fixed number, because the data folder on the server must belong to the same user.
RUN useradd --uid 10001 --no-create-home --home-dir /tmp palc

WORKDIR /opt/palc
COPY --from=packages /opt/palc/node_modules ./node_modules
COPY . .

ENV NODE_ENV=production HOME=/tmp
USER palc
CMD ["node", "backend/src/server.js"]
