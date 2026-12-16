FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS packages
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit && npm cache clean --force
FROM packages AS local
COPY tsconfig.json next.config.mjs ./
COPY app app
COPY app/archief.svg public/archief.svg
COPY lib lib
COPY workers workers
COPY db db
COPY tests tests
COPY assets/huisstijl/TRIP_svg.svg public/trip.svg
COPY assets/huisstijl/TRIP-Logo-NL-zwart-RGB-pdf.jpg public/trip-full.jpg
RUN mkdir .next && touch next-env.d.ts tsconfig.tsbuildinfo && chown node:node .next next-env.d.ts tsconfig.tsbuildinfo tsconfig.json
USER node
CMD ["node","node_modules/next/dist/bin/next","dev","--webpack","-H","0.0.0.0","-p","3000"]
