# Artifact registry & dependency mirroring (T-031)

## Container images
Push builds to a private registry with immutable tags and scan-on-push:

```bash
# Example (any OCI registry works: ECR/GCR/ACR/GHCR/self-hosted Harbor)
docker build -f infrastructure/docker/Dockerfile.api -t <registry>/patchline-api:<git-sha> .
docker push <registry>/patchline-api:<git-sha>
```

- Tag policy: immutable `<semver>` + `<git-sha>`; `latest` only from `master` CI.
- Retention: keep last 20 tags per repo; lifecycle-expire untagged after 7d.
- Scanning: Trivy in CI (see `.github/workflows/security.yml`) + registry scan-on-push.

## npm dependencies
- CI uses `npm ci` with the committed `package-lock.json` + cache (`.github/workflows/ci.yml`).
- Optional mirror: point `.npmrc` `registry=` at your Verdaccio/Nexus mirror and
  `npm install --registry <mirror>` in CI for outage resilience.

## Kubernetes pull-through
Set `.imagePullSecrets` (or a node-level mirror) to your registry so
`patchline-api:<tag>` resolves from the mirror in `infrastructure/k8s/`.
