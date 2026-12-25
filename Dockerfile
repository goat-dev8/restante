# A clean room to check everything in: Node, Rust, the Stellar tools and a browser. It holds no key and needs none.
#
#   docker build -t restante .
#   docker run --rm -it -p 4300:4300 restante            all checks, and then the page on http://localhost:4300
#   docker run --rm -it -p 4300:4300 restante bash       a shell, to look around by yourself
FROM node:22-bookworm

ENV STELLAR_CLI=30.1.0 PATH="/root/.cargo/bin:$PATH"
RUN apt-get update && apt-get install -y --no-install-recommends build-essential pkg-config libdbus-1-3 libudev1 \
  && rm -rf /var/lib/apt/lists/* \
  && curl -sSfL https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain none \
  && curl -sSfL "https://github.com/stellar/stellar-cli/releases/download/v$STELLAR_CLI/stellar-cli-$STELLAR_CLI-$(uname -m)-unknown-linux-gnu.tar.gz" \
  | tar xz -C /usr/local/bin stellar

WORKDIR /restante
COPY contracts/rust-toolchain.toml contracts/
RUN cd contracts && rustup toolchain install
COPY site/package.json site/package-lock.json site/
RUN cd site && npm ci --no-audit --no-fund
COPY . .

EXPOSE 4300
CMD ["bash", "-c", "./judge.sh && cd site && npm run dev -- --host"]
