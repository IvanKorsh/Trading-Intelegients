#!/usr/bin/env python3
"""
Trading Intelligence V2 — Windows Desktop Launcher
Provides single-click startup with dedicated PyWebView (WebView2) window,
embedded FastAPI server, single-instance enforcement, and clean termination.
"""

import os
import sys
import time
import socket
import logging
import argparse
import threading
import urllib.request
from pathlib import Path
from typing import Optional

# Ensure project root is in sys.path
SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

# Mutex name for single-instance enforcement
MUTEX_NAME = "TradingIntelligenceV2_SingleInstance_Mutex"
WINDOW_TITLE = "Trading Intelligence V2"

logger = logging.getLogger("TradingLauncher")


def setup_logging(debug: bool, log_path: Path):
    """Configures file and stream logging for the launcher."""
    log_path.parent.mkdir(parents=True, exist_ok=True)
    level = logging.DEBUG if debug else logging.INFO
    handlers = [logging.FileHandler(str(log_path), encoding="utf-8")]
    if debug or sys.stdout is not None:
        handlers.append(logging.StreamHandler(sys.stdout))

    logging.basicConfig(
        level=level,
        format="%(asctime)s [%(levelname)s] [%(name)s] %(message)s",
        handlers=handlers,
        force=True,
    )


def show_error_dialog(title: str, message: str):
    """Displays a native Windows error message box so the user is never left wondering."""
    if sys.platform == "win32":
        try:
            import ctypes
            MB_ICONERROR = 0x00000010
            MB_OK = 0x00000000
            ctypes.windll.user32.MessageBoxW(0, message, title, MB_ICONERROR | MB_OK)
        except Exception:
            pass


def is_other_process_running() -> bool:
    """Checks whether another process with Trading Intelligence executable is running."""
    if sys.platform != "win32":
        return False
    try:
        import ctypes
        kernel32 = ctypes.windll.kernel32
        TH32CS_SNAPPROCESS = 0x00000002

        class PROCESSENTRY32(ctypes.Structure):
            _fields_ = [
                ("dwSize", ctypes.c_ulong),
                ("cntUsage", ctypes.c_ulong),
                ("th32ProcessID", ctypes.c_ulong),
                ("th32DefaultHeapID", ctypes.c_void_p),
                ("th32ModuleID", ctypes.c_ulong),
                ("cntThreads", ctypes.c_ulong),
                ("th32ParentProcessID", ctypes.c_ulong),
                ("pcPriClassBase", ctypes.c_long),
                ("dwFlags", ctypes.c_ulong),
                ("szExeFile", ctypes.c_wchar * 260),
            ]

        snapshot = kernel32.CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)
        if snapshot == -1:
            return False

        entry = PROCESSENTRY32()
        entry.dwSize = ctypes.sizeof(PROCESSENTRY32)
        my_pid = os.getpid()

        has_other = False
        if kernel32.Process32FirstW(snapshot, ctypes.byref(entry)):
            while True:
                name = entry.szExeFile.lower()
                if "trading intelligence" in name and entry.th32ProcessID != my_pid:
                    has_other = True
                    break
                if not kernel32.Process32NextW(snapshot, ctypes.byref(entry)):
                    break

        kernel32.CloseHandle(snapshot)
        return has_other
    except Exception as e:
        logger.debug(f"Error checking other processes: {e}")
        return False


def check_and_activate_single_instance() -> Optional[object]:
    """
    Acquires Windows named mutex to ensure single instance.
    If another instance is running, waits up to 3s for window, focuses it, and exits.
    If mutex was left by a dead/stale instance, continues startup.
    """
    if sys.platform != "win32":
        return None

    import ctypes

    kernel32 = ctypes.windll.kernel32
    user32 = ctypes.windll.user32
    ERROR_ALREADY_EXISTS = 183

    mutex_handle = kernel32.CreateMutexW(None, False, MUTEX_NAME)
    last_error = kernel32.GetLastError()

    if last_error == ERROR_ALREADY_EXISTS:
        logger.info("Existing mutex detected. Waiting for existing window...")
        found_hwnd = None

        # Give up to 3 seconds for the window to appear if another instance just launched
        for _ in range(6):
            found_hwnd = user32.FindWindowW(None, WINDOW_TITLE)
            if not found_hwnd:
                # Fallback: search by partial title in top-level visible windows
                @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
                def enum_cb(hwnd, lparam):
                    nonlocal found_hwnd
                    if user32.IsWindowVisible(hwnd):
                        length = user32.GetWindowTextLengthW(hwnd)
                        if length > 0:
                            buff = ctypes.create_unicode_buffer(length + 1)
                            user32.GetWindowTextW(hwnd, buff, length + 1)
                            if "Trading Intelligence" in buff.value:
                                found_hwnd = hwnd
                                return False
                    return True

                user32.EnumWindows(enum_cb, 0)

            if found_hwnd:
                break
            time.sleep(0.5)

        if found_hwnd:
            SW_RESTORE = 9
            user32.ShowWindow(found_hwnd, SW_RESTORE)
            user32.SetForegroundWindow(found_hwnd)
            logger.info("Existing window restored and focused.")
            kernel32.CloseHandle(mutex_handle)
            sys.exit(0)
        else:
            # Check if another Trading Intelligence process is actually alive
            if is_other_process_running():
                logger.info("Another process is alive but window handle not found yet.")
                kernel32.CloseHandle(mutex_handle)
                sys.exit(0)
            else:
                logger.warning("Stale mutex detected from terminated process. Proceeding with launch.")

    return mutex_handle


def find_free_port(preferred_port: int = 8000) -> int:
    """Finds an available local port starting with preferred_port, checking bind and connect."""
    # First test preferred port
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 0)
        try:
            s.bind(("127.0.0.1", preferred_port))
            # Test if another process is currently listening on it
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as test_s:
                test_s.settimeout(0.2)
                if test_s.connect_ex(("127.0.0.1", preferred_port)) != 0:
                    return preferred_port
        except OSError:
            pass

    # Fallback to ephemeral port assigned by OS
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class UvicornServerThread(threading.Thread):
    """Runs FastAPI uvicorn server in a separate background daemon thread."""

    def __init__(self, host: str, port: int, debug: bool = False):
        super().__init__(daemon=True, name="FastAPIServerThread")
        self.host = host
        self.port = port
        self.debug = debug
        self.server = None
        self.error: Optional[Exception] = None
        self._started_event = threading.Event()

    def run(self):
        try:
            import uvicorn
            from backend.main import app

            config = uvicorn.Config(
                app=app,
                host=self.host,
                port=self.port,
                log_config=None,
                access_log=False,
                loop="asyncio",
            )
            self.server = uvicorn.Server(config)
            self._started_event.set()
            self.server.run()
        except Exception as e:
            self.error = e
            logger.exception(f"Uvicorn server crashed with exception: {e}")
            self._started_event.set()

    def stop(self):
        if self.server:
            logger.info("Stopping FastAPI uvicorn server...")
            self.server.should_exit = True


def wait_for_backend_health(
    host: str,
    port: int,
    server_thread: Optional[UvicornServerThread] = None,
    timeout_sec: float = 15.0
) -> bool:
    """Polls the backend healthcheck endpoint until ready, thread error, or timeout."""
    url = f"http://{host}:{port}/api/health"
    start_time = time.time()
    while time.time() - start_time < timeout_sec:
        if server_thread and server_thread.error:
            logger.error(f"Server thread error: {server_thread.error}")
            return False
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "TradingLauncher/2.0"})
            with urllib.request.urlopen(req, timeout=0.5) as resp:
                if resp.status == 200:
                    elapsed = (time.time() - start_time) * 1000.0
                    logger.info(f"Backend is healthy at {url} (ready in {elapsed:.1f}ms)")
                    return True
        except Exception:
            time.sleep(0.05)
    return False


def main():
    parser = argparse.ArgumentParser(description="Trading Intelligence V2 Desktop Launcher")
    parser.add_argument("--debug", action="store_true", help="Enable developer tools and debug logging")
    parser.add_argument("--port", type=int, default=None, help="Force specific HTTP port")
    parser.add_argument("--headless", action="store_true", help="Run backend server only without GUI window")
    args = parser.parse_args()

    from backend.config import BASE_DIR, settings

    # Ensure working directory matches BASE_DIR regardless of launch origin
    try:
        os.chdir(str(BASE_DIR))
    except Exception as e:
        pass

    # Resolve paths
    log_file = settings.DATA_DIR / "launcher.log"
    debug_mode = args.debug or os.getenv("TRADING_DEBUG", "0").lower() in ("1", "true")
    setup_logging(debug=debug_mode, log_path=log_file)
    logger.info("=== Starting Trading Intelligence V2 Desktop Launcher ===")
    logger.info(f"Base Directory: {BASE_DIR}")
    logger.info(f"Data Directory: {settings.DATA_DIR}")
    logger.info(f"Database Path:  {settings.DB_PATH}")

    # Enforce single instance
    mutex_ref = check_and_activate_single_instance()

    server_thread = None
    try:
        # Determine port
        port = args.port or find_free_port(8000)
        host = "127.0.0.1"
        logger.info(f"Binding backend to http://{host}:{port}")

        # Start FastAPI server in background thread
        server_thread = UvicornServerThread(host=host, port=port, debug=debug_mode)
        server_thread.start()

        # Wait for server readiness
        if not wait_for_backend_health(host, port, server_thread=server_thread, timeout_sec=15.0):
            err_msg = f"Backend healthcheck failed to respond on port {port}!"
            if server_thread and server_thread.error:
                err_msg += f"\nДеталі помилки: {server_thread.error}"
            logger.error(err_msg)
            show_error_dialog(
                "Trading Intelligence V2 — Помилка запуску",
                f"Не вдалося запустити локальний бекенд Trading Intelligence V2.\n\n"
                f"{err_msg}\n\n"
                f"Лог-файл: {log_file}"
            )
            if server_thread:
                server_thread.stop()
            sys.exit(1)

        if args.headless:
            logger.info("Headless mode active. Press Ctrl+C to terminate.")
            try:
                while True:
                    time.sleep(1)
            except KeyboardInterrupt:
                logger.info("Shutdown requested.")
            finally:
                if server_thread:
                    server_thread.stop()
                sys.exit(0)

        # Initialize PyWebView desktop window
        try:
            import webview

            # Configure WebView settings
            webview.settings["ALLOW_DOWNLOADS"] = True
            webview.settings["ALLOW_FILE_URLS"] = True
            webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True

            icon_candidates = [
                BASE_DIR / "assets" / "branding" / "trading-intelligence-v2-desktop.ico",
                BASE_DIR / "app_icon.ico",
                Path(sys.executable).parent / "assets" / "branding" / "trading-intelligence-v2-desktop.ico" if getattr(sys, "frozen", False) else None,
                Path(sys.executable).parent / "app_icon.ico" if getattr(sys, "frozen", False) else None,
                Path(getattr(sys, "_MEIPASS", "")) / "assets" / "branding" / "trading-intelligence-v2-desktop.ico" if hasattr(sys, "_MEIPASS") else None,
                Path(getattr(sys, "_MEIPASS", "")) / "app_icon.ico" if hasattr(sys, "_MEIPASS") else None,
            ]
            icon_path = next((p for p in icon_candidates if p and p.is_file()), None)

            storage_path = str(settings.DATA_DIR / "webview_profile")

            window = webview.create_window(
                title=WINDOW_TITLE,
                url=f"http://{host}:{port}",
                width=1440,
                height=900,
                min_size=(1024, 700),
                background_color="#0a0a0c",
                text_select=True,
                confirm_close=False,
            )

            def on_closed():
                logger.info("Desktop window closed by user. Initiating clean application shutdown...")
                if server_thread:
                    server_thread.stop()

            window.events.closed += on_closed

            logger.info("Starting PyWebView main window loop...")
            webview.start(
                debug=debug_mode,
                private_mode=False,
                storage_path=storage_path,
                icon=str(icon_path) if icon_path else None,
            )

        except Exception as e:
            logger.exception(f"Error occurred in desktop window loop: {e}")
            show_error_dialog(
                "Trading Intelligence V2 — Помилка вікна",
                f"Помилка створення вікна застосунку:\n{e}\n\n"
                f"Перевірте наявність Microsoft Edge WebView2 Runtime.\n"
                f"Лог-файл: {log_file}"
            )
    except Exception as e:
        logger.exception(f"Unhandled error in main launcher loop: {e}")
        show_error_dialog(
            "Trading Intelligence V2 — Критична помилка",
            f"Несподівана помилка:\n{e}\n\nЛог-файл: {log_file}"
        )
    finally:
        logger.info("Desktop launcher exiting cleanly.")
        if server_thread:
            server_thread.stop()
        time.sleep(0.2)
        # Release mutex on exit
        if mutex_ref and sys.platform == "win32":
            import ctypes
            ctypes.windll.kernel32.CloseHandle(mutex_ref)
        os._exit(0)


if __name__ == "__main__":
    main()
