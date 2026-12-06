# DespachoVault APT Repository

Repositorio puente APT para instalar `despachovault` en Debian y Ubuntu mediante `apt update && apt install despachovault`.

## Instalación para usuarios

### Opción 1: Con firma GPG (Recomendado)

```bash
curl -fsSL https://despachovault.github.io/apt/despachovault.gpg | sudo gpg --dearmor -o /usr/share/keyrings/despachovault.gpg
echo "deb [signed-by=/usr/share/keyrings/despachovault.gpg] https://despachovault.github.io/apt stable main" | sudo tee /etc/apt/sources.list.d/despachovault.list
sudo apt update && sudo apt install despachovault
```

### Opción 2: Sin firma GPG (solo pruebas / sin clave configurada)

```bash
echo "deb [trusted=yes] https://despachovault.github.io/apt stable main" | sudo tee /etc/apt/sources.list.d/despachovault.list
sudo apt update && sudo apt install despachovault
```

---

## Configuración del repositorio puente (una sola vez)

1. **Activar GitHub Pages**:
   - Ve a **Settings → Pages** en este repositorio (`despachovault/apt`).
   - En **Source**, selecciona **Deploy from a branch**.
   - Selecciona la rama `main` y la carpeta `/ (root)`, y guarda.
   - El repositorio quedará servido en `https://despachovault.github.io/apt`.

2. **Configurar firma GPG (Opcional pero recomendado)**:
   - Genera una clave GPG si no tienes una:
     ```bash
     gpg --full-generate-key
     gpg --armor --export-secret-keys <KEY_ID>
     ```
   - En **Settings → Secrets and variables → Actions** de `despachovault/apt`, añade:
     - `GPG_PRIVATE_KEY`: la clave privada exportada.
     - `GPG_PASSPHRASE`: (opcional) la contraseña de la clave si tiene una.

3. **Cómo publicar nuevos `.deb`**:
   - **Automático desde Releases**: Ejecuta el workflow **Update APT Repository** (`workflow_dispatch`) en GitHub Actions; descargará automáticamente los `.deb` de la última release de `despachovault/despachovault`, generará `Packages`, `Packages.gz`, `Release`, `Release.gpg` e `InRelease`, y hará commit.
   - **Manual**: Coloca los archivos `.deb` en `pool/main/d/despachovault/` y haz push a `main` (o ejecuta `./scripts/build-apt-repo.sh` localmente).