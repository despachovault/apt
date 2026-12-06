#!/usr/bin/env bash
set -euo pipefail

# Ensure pool directory exists
mkdir -p pool/main/d/despachovault

# Supported architectures
ARCHS=("amd64" "arm64")

for arch in "${ARCHS[@]}"; do
  DIST_DIR="dists/stable/main/binary-${arch}"
  mkdir -p "$DIST_DIR"
  
  # Generate Packages and Packages.gz
  dpkg-scanpackages --multiversion --arch "$arch" pool/ > "${DIST_DIR}/Packages"
  gzip -9c "${DIST_DIR}/Packages" > "${DIST_DIR}/Packages.gz"
done

# Generate Release file
cat > /tmp/apt-ftparchive.conf <<EOF
APT::FTPArchive::Release::Origin "DespachoVault";
APT::FTPArchive::Release::Label "DespachoVault";
APT::FTPArchive::Release::Suite "stable";
APT::FTPArchive::Release::Codename "stable";
APT::FTPArchive::Release::Architectures "amd64 arm64";
APT::FTPArchive::Release::Components "main";
APT::FTPArchive::Release::Description "Repositorio APT oficial de DespachoVault";
EOF

apt-ftparchive -c /tmp/apt-ftparchive.conf release dists/stable > dists/stable/Release
rm -f /tmp/apt-ftparchive.conf

echo "APT repository metadata generated in dists/stable/"
