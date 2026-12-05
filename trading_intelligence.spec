# -*- mode: python ; coding: utf-8 -*-

from PyInstaller.utils.hooks import collect_data_files, collect_submodules
import sys
from pathlib import Path

block_cipher = None

# Collect all backend submodules and routes
hidden_imports = [
    'uvicorn',
    'uvicorn.logging',
    'uvicorn.loops',
    'uvicorn.loops.auto',
    'uvicorn.loops.asyncio',
    'uvicorn.protocols',
    'uvicorn.protocols.http',
    'uvicorn.protocols.http.auto',
    'uvicorn.protocols.http.h11_impl',
    'uvicorn.protocols.websockets',
    'uvicorn.protocols.websockets.auto',
    'uvicorn.lifespan',
    'uvicorn.lifespan.on',
    'uvicorn.lifespan.off',
    'webview',
    'webview.platforms.winforms',
    'webview.platforms.edgechromium',
    'clr_loader',
    'pythonnet',
    'sqlite3',
    'pydantic',
    'pydantic_core',
    'fastapi',
    'starlette',
    'sqlalchemy',
    'sqlalchemy.sql.default_comparator',
]

hidden_imports += collect_submodules('backend')
hidden_imports += collect_submodules('webview')
hidden_imports += [
    'backend.routes.post_exit',
    'backend.services.post_exit_service',
    'backend.models.post_exit',
    'backend.services.post_exit.provider',
    'backend.services.post_exit.analyzer',
    'backend.routes.sandbox',
    'backend.services.market_data_service',
    'backend.api.endpoints.sandbox',
]

# Datas: include frontend/dist and app icons
# Note: Live user database data/trading_v2.db is strictly external and NOT bundled into binary
datas = [
    ('frontend/dist', 'frontend/dist'),
    ('assets/branding/trading-intelligence-v2-desktop.ico', 'assets/branding'),
    ('app_icon.ico', '.'),
]

a = Analysis(
    ['desktop_main.py'],
    pathex=['.'],
    binaries=[],
    datas=datas,
    hiddenimports=hidden_imports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=['tkinter', 'matplotlib', 'scipy', 'numpy', 'IPython', 'pytest'],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='Trading Intelligence',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon='assets/branding/trading-intelligence-v2-desktop.ico',
)

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name='Trading Intelligence',
)
