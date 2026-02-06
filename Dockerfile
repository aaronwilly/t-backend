# Use Node.js LTS version as base
FROM node:20-bullseye

# Install dependencies for Playwright and Chromium
RUN apt-get update && apt-get install -y \
    libwebkit2gtk-4.0-dev \
    build-essential \
    python3 \
    make \
    g++ \
    curl \
    wget \
    libssl-dev \
    libgconf-2-4 \
    libxss1 \
    libasound2 \
    libatk1.0-0 \
    libc6 \
    libcairo2 \
    libcups2 \
    libdbus-1-3 \
    libexpat1 \
    libfontconfig1 \
    libgcc1 \
    libgconf-2-4 \
    libgdk-pixbuf2.0-0 \
    libglib2.0-0 \
    libgtk-3-0 \
    libnspr4 \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libstdc++6 \
    libx11-6 \
    libx11-xcb1 \
    libxcb1 \
    libxcomposite1 \
    libxcursor1 \
    libxdamage1 \
    libxext6 \
    libxfixes3 \
    libxi6 \
    libxrandr2 \
    libxrender1 \
    libxss1 \
    libxtst6 \
    ca-certificates \
    fonts-liberation \
    libappindicator1 \
    libnss3 \
    lsb-release \
    xdg-utils \
    && rm -rf /var/lib/apt/lists/*

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./
COPY pnpm-lock.yaml ./

# Install pnpm
RUN npm install -g pnpm

# Install dependencies
RUN pnpm install

# Rebuild bcrypt
RUN cd node_modules/bcrypt && npm rebuild bcrypt --build-from-source

# Install Playwright browsers
RUN npx playwright install chromium

# Copy the rest of the application
COPY . .

# Build the application
RUN pnpm run build

# # Verify build output and main.js existence
# RUN echo "Verifying build output..." && \
#     echo "Contents of /app:" && ls -la && \
#     echo "Contents of /app/dist:" && ls -la dist/ && \
#     echo "Contents of /app/dist/src (if exists):" && ls -la dist/src/ || true && \
#     if [ ! -f dist/src/main.js ]; then \
#         echo "Error: dist/src/main.js not found!" && \
#         exit 1; \
#     fi

# Expose the port your app runs on (3000 for production)
EXPOSE 3000

# Start the application with increased memory limit (14GB)
CMD ["node", "--max-old-space-size=14336", "dist/main.js"] 