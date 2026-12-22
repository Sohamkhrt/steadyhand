#include <windows.h>
#include <commctrl.h>
#include <dwmapi.h>
#include <objidl.h>
#include <shellapi.h>

#include <algorithm>
#include <cmath>
#include <memory>
#include <string>
using std::max;
using std::min;
#include <gdiplus.h>

#include "dwell_ring.h"
#include "pointer_service.h"
#include "theme.h"
#include "trace_view.h"

namespace {

constexpr wchar_t kWindowClass[] = L"SteadyHandWindow";
constexpr wchar_t kSettingsKey[] = L"Software\\SteadyHand";
constexpr UINT kTrayMessage = WM_APP + 1;
constexpr UINT kShowMessage = WM_APP + 2;
constexpr UINT_PTR kRefreshTimer = 1;
/** Auto-click choices, tenths of a second. */
constexpr int kAutoClickTimes[] = {0, 10, 15, 20, 30};
constexpr const wchar_t* kAutoClickLabels[] = {L"Off", L"1 s", L"1.5 s", L"2 s", L"3 s"};
constexpr int kAutoClickChoices = 5;
constexpr int kWidth = 400, kHeight = 626;  // client size at 96 DPI
constexpr int kPanelTop = 80, kPanelBottom = 220;

enum Id : int {
    kToggle = 100,
    kTrace,
    kHeadline,
    kDetail,
    kSteadinessLabel,
    kSteadinessValue,
    kSteadiness,
    kSteadinessHint,
    kPracticeLabel,
    kPractice,  // one id per preset
    kPracticeHint = kPractice + int(steady::kTremorPresets.size()),
    kShortcuts,
    kQuit,
    kAutoLabel,
    kAuto,  // one id per choice
    kAutoHint = kAuto + kAutoClickChoices,
    kAutoToggle,
    kTrayShow,
};

struct Shortcut {
    UINT modifiers, key;
    const wchar_t* name;
};
// The second choice is used if another program already owns the first.
constexpr Shortcut kToggleKeys[] = {{MOD_CONTROL | MOD_ALT, 'S', L"Ctrl+Alt+S"},
                                    {MOD_CONTROL | MOD_ALT | MOD_SHIFT, 'S', L"Ctrl+Alt+Shift+S"}};
constexpr Shortcut kAutoKeys[] = {{MOD_CONTROL | MOD_ALT, 'C', L"Ctrl+Alt+C"},
                                  {MOD_CONTROL | MOD_ALT | MOD_SHIFT, 'C', L"Ctrl+Alt+Shift+C"}};
constexpr Shortcut kQuitKeys[] = {{MOD_CONTROL | MOD_ALT, 'Q', L"Ctrl+Alt+Q"},
                                  {MOD_CONTROL | MOD_ALT | MOD_SHIFT, 'Q', L"Ctrl+Alt+Shift+Q"}};

DWORD loadNumber(const wchar_t* name, DWORD fallback) {
    DWORD value = 0, size = sizeof value;
    const LSTATUS s = RegGetValueW(HKEY_CURRENT_USER, kSettingsKey, name, RRF_RT_REG_DWORD, nullptr, &value, &size);
    return s == ERROR_SUCCESS ? value : fallback;
}

void saveNumber(const wchar_t* name, DWORD value) {
    RegSetKeyValueW(HKEY_CURRENT_USER, kSettingsKey, name, REG_DWORD, &value, sizeof value);
}

class App {
public:
    explicit App(HWND window) : window_(window) {
        settings_.steadying = loadNumber(L"On", 0) != 0;
        settings_.steadiness = std::min<int>(100, loadNumber(L"Steadiness", steady::kDefaultSteadiness));
        autoChoice_ = std::clamp<int>(loadNumber(L"AutoClickChoice", 2), 1, kAutoClickChoices - 1);
        if (loadNumber(L"AutoClick", 0)) settings_.autoClick = kAutoClickTimes[autoChoice_];
        toggleKey_ = registerShortcut(kToggle, kToggleKeys);
        autoKey_ = registerShortcut(kAutoToggle, kAutoKeys);
        quitKey_ = registerShortcut(kQuit, kQuitKeys);
        createControls();
        rescale(GetDpiForWindow(window_));
        addTrayIcon();
        service_.apply(settings_);
        refresh();
        SetTimer(window_, kRefreshTimer, 33, nullptr);
    }

    ~App() {
        Shell_NotifyIconW(NIM_DELETE, &tray_);
        for (HFONT f : {font_, small_, bold_}) DeleteObject(f);
        DeleteObject(background_);
        DeleteObject(surface_);
    }

    LRESULT handle(UINT message, WPARAM w, LPARAM l) {
        if (message == taskbarCreated_) {  // Explorer restarted and forgot the icon
            addTrayIcon();
            return 0;
        }
        switch (message) {
            case WM_COMMAND:
                onCommand(LOWORD(w));
                return 0;
            case WM_HOTKEY:
                onCommand(int(w));
                return 0;
            case WM_HSCROLL:
                onSteadiness();
                return 0;
            case WM_NOTIFY:
                return onNotify(*reinterpret_cast<NMHDR*>(l));
            case WM_TIMER:
                if (IsWindowVisible(window_)) refresh();
                showRing();
                return 0;
            case WM_CTLCOLORSTATIC:
                return onStaticColor(reinterpret_cast<HDC>(w), GetDlgCtrlID(reinterpret_cast<HWND>(l)));
            case WM_ERASEBKGND:
                onErase(reinterpret_cast<HDC>(w));
                return 1;
            case WM_DPICHANGED: {
                const RECT& r = *reinterpret_cast<RECT*>(l);
                rescale(HIWORD(w));
                SetWindowPos(window_, nullptr, r.left, r.top, r.right - r.left, r.bottom - r.top,
                             SWP_NOZORDER | SWP_NOACTIVATE);
                return 0;
            }
            case WM_CLOSE:
                ShowWindow(window_, SW_HIDE);
                notifyHidden();
                return 0;
            case WM_DESTROY:
                PostQuitMessage(0);
                return 0;
            case kShowMessage:
                show();
                return 0;
            case kTrayMessage:
                if (LOWORD(l) == NIN_SELECT || LOWORD(l) == NIN_KEYSELECT || LOWORD(l) == NIN_BALLOONUSERCLICK) show();
                if (LOWORD(l) == WM_CONTEXTMENU) showTrayMenu(GET_X(w), GET_Y(w));
                return 0;
        }
        return DefWindowProcW(window_, message, w, l);
    }

private:
    static int GET_X(WPARAM w) { return static_cast<short>(LOWORD(w)); }
    static int GET_Y(WPARAM w) { return static_cast<short>(HIWORD(w)); }

    int px(double dip) const { return int(std::lround(dip * dpi_ / 96.0)); }
    HWND item(int id) const { return GetDlgItem(window_, id); }

    void setText(int id, const std::wstring& text) {
        wchar_t old[256];
        GetDlgItemTextW(window_, id, old, 256);
        if (text != old) SetDlgItemTextW(window_, id, text.c_str());
    }

    // Set-up ----------------------------------------------------------------

    template <size_t N>
    std::wstring registerShortcut(int id, const Shortcut (&choices)[N]) {
        for (const Shortcut& s : choices)
            if (RegisterHotKey(window_, id, s.modifiers | MOD_NOREPEAT, s.key)) return s.name;
        return L"";
    }

    HWND add(const wchar_t* cls, const wchar_t* text, DWORD style, int id) {
        return CreateWindowW(cls, text, WS_CHILD | WS_VISIBLE | style, 0, 0, 0, 0, window_,
                             reinterpret_cast<HMENU>(INT_PTR(id)), GetModuleHandleW(nullptr), nullptr);
    }

    void createControls() {
        add(L"BUTTON", L"", WS_TABSTOP | BS_PUSHBUTTON, kToggle);
        trace_view::create(window_, kTrace);
        add(L"STATIC", L"", SS_NOPREFIX, kHeadline);
        add(L"STATIC", L"", SS_NOPREFIX, kDetail);
        add(L"STATIC", L"", SS_RIGHT, kSteadinessValue);
        add(L"STATIC", L"Steadiness", 0, kSteadinessLabel);  // just before the slider, so screen readers use it as its name
        const HWND slider = add(TRACKBAR_CLASSW, L"", WS_TABSTOP | TBS_NOTICKS | TBS_FIXEDLENGTH, kSteadiness);
        SendMessageW(slider, TBM_SETRANGE, FALSE, MAKELPARAM(0, 100));
        SendMessageW(slider, TBM_SETLINESIZE, 0, 5);
        SendMessageW(slider, TBM_SETPAGESIZE, 0, 10);
        SendMessageW(slider, TBM_SETPOS, TRUE, settings_.steadiness);
        add(L"STATIC", L"Higher is steadier, but slower to follow your hand.", 0, kSteadinessHint);
        add(L"STATIC", L"Auto-click", 0, kAutoLabel);
        for (int i = 0; i < kAutoClickChoices; i++) {
            const DWORD first = i == 0 ? WS_GROUP | WS_TABSTOP : 0;
            add(L"BUTTON", kAutoClickLabels[i], first | BS_AUTORADIOBUTTON | BS_PUSHLIKE, kAuto + i);
        }
        checkAutoClick();
        add(L"STATIC", L"Rest the pointer. A ring fills, then it clicks.", WS_GROUP, kAutoHint);
        add(L"STATIC", L"Practice tremor", 0, kPracticeLabel);
        for (size_t i = 0; i < steady::kTremorPresets.size(); i++) {
            const DWORD first = i == 0 ? WS_GROUP | WS_TABSTOP : 0;
            add(L"BUTTON", steady::kTremorPresets[i].label, first | BS_AUTORADIOBUTTON | BS_PUSHLIKE, kPractice + int(i));
        }
        CheckRadioButton(window_, kPractice, kPracticeHint - 1, kPractice);
        add(L"STATIC", L"Adds a shake, to try it with a steady hand.", WS_GROUP, kPracticeHint);

        std::wstring keys;
        if (!toggleKey_.empty()) keys += toggleKey_ + L": on or off.  ";
        if (!autoKey_.empty()) keys += autoKey_ + L": auto-click.";
        if (!quitKey_.empty()) keys += L"\n" + quitKey_ + L": quit and restore your normal pointer.";
        add(L"STATIC", keys.c_str(), 0, kShortcuts);
        add(L"BUTTON", L"Quit SteadyHand", WS_TABSTOP | BS_PUSHBUTTON, kQuit);
    }

    void rescale(UINT dpi) {
        dpi_ = dpi;
        const auto font = [&](double size, int weight) {
            return CreateFontW(-px(size), 0, 0, 0, weight, 0, 0, 0, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
        };
        for (HFONT f : {font_, small_, bold_}) DeleteObject(f);
        font_ = font(16, FW_NORMAL);
        small_ = font(14, FW_NORMAL);
        bold_ = font(20, FW_SEMIBOLD);

        const auto place = [&](int id, double x, double y, double w, double h, HFONT f) {
            SetWindowPos(item(id), nullptr, px(x), px(y), px(w), px(h), SWP_NOZORDER | SWP_NOACTIVATE);
            SendMessageW(item(id), WM_SETFONT, reinterpret_cast<WPARAM>(f), TRUE);
        };
        place(kToggle, 20, 14, 360, 54, bold_);
        place(kTrace, 0, kPanelTop, kWidth, 78, font_);
        place(kHeadline, 20, 160, 360, 28, bold_);
        place(kDetail, 20, 188, 360, 22, font_);
        place(kSteadinessLabel, 20, 230, 200, 24, font_);
        place(kSteadinessValue, 280, 230, 100, 24, font_);
        place(kSteadiness, 12, 252, 376, 36, font_);
        place(kSteadinessHint, 20, 288, 360, 20, small_);
        place(kAutoLabel, 20, 318, 360, 24, font_);
        for (int i = 0; i < kAutoClickChoices; i++) place(kAuto + i, 20 + 73.6 * i, 343, 65.6, 44, small_);
        place(kAutoHint, 20, 391, 372, 20, small_);
        place(kPracticeLabel, 20, 421, 360, 24, font_);
        constexpr double kEdges[] = {20, 86, 198, 296, 388};  // wide enough for each label
        for (int i = 0; i < 4; i++) place(kPractice + i, kEdges[i], 446, kEdges[i + 1] - kEdges[i] - 8, 44, small_);
        place(kPracticeHint, 20, 494, 372, 20, small_);
        place(kShortcuts, 20, 524, 372, 40, small_);
        place(kQuit, 20, 570, 360, 44, font_);
        SendMessageW(item(kSteadiness), TBM_SETTHUMBLENGTH, px(30), 0);
        InvalidateRect(window_, nullptr, TRUE);
    }

    // Behaviour ---------------------------------------------------------------

    void onCommand(int id) {
        if (id == kToggle) {
            settings_.steadying = !settings_.steadying;
            saveNumber(L"On", settings_.steadying);
        } else if (id >= kPractice && id < kPracticeHint) {
            settings_.practice = id - kPractice;
        } else if (id >= kAuto && id < kAutoHint) {
            setAutoClick(id - kAuto);
        } else if (id == kAutoToggle) {
            setAutoClick(settings_.autoClick ? 0 : autoChoice_);
        } else if (id == kQuit) {
            service_.apply({});  // give the mouse back first
            DestroyWindow(window_);
            return;
        } else if (id == kTrayShow) {
            show();
            return;
        } else {
            return;
        }
        service_.apply(settings_);
        updateTrayTip();
        refresh();
        for (int i = kPractice; i < kPracticeHint; i++) InvalidateRect(item(i), nullptr, FALSE);
        for (int i = kAuto; i < kAutoHint; i++) InvalidateRect(item(i), nullptr, FALSE);
    }

    void setAutoClick(int choice) {
        settings_.autoClick = kAutoClickTimes[choice];
        if (choice > 0) autoChoice_ = choice;
        saveNumber(L"AutoClick", choice > 0);
        saveNumber(L"AutoClickChoice", autoChoice_);
        checkAutoClick();
    }

    void checkAutoClick() {
        CheckRadioButton(window_, kAuto, kAutoHint - 1, kAuto + (settings_.autoClick ? autoChoice_ : 0));
    }

    void showRing() {
        const PointerStatus s = service_.status();
        ring_.show(s.cursor, s.dwell);
    }

    void onSteadiness() {
        const int value = int(SendMessageW(item(kSteadiness), TBM_GETPOS, 0, 0));
        if (value == settings_.steadiness) return;
        settings_.steadiness = value;
        saveNumber(L"Steadiness", value);
        service_.apply(settings_);
        refresh();
    }

    void refresh() {
        const PointerStatus s = service_.status();
        setText(kToggle, settings_.steadying ? L"Turn off" : L"Turn on");
        setText(kSteadinessValue, std::to_wstring(settings_.steadiness));

        std::wstring headline = L"SteadyHand is off", detail = L"Your pointer is not being changed.";
        if (!s.hooked) {
            headline = L"Windows blocked SteadyHand";
            detail = L"Quit, then open it again.";
        } else if (settings_.active()) {
            wchar_t text[80];
            const bool removing = settings_.steadying;
            if (!s.reading || (!s.touched && settings_.practice == 0)) {
                headline = L"Move your mouse";
                detail = L"SteadyHand measures any tremor as you move.";
            } else if (!s.reading->peakHz) {
                headline = L"No tremor detected";
                detail = L"Your pointer passes through almost directly.";
            } else {
                swprintf(text, 80, L"%.1f Hz tremor", *s.reading->peakHz);
                headline = text;
                if (removing && s.reading->suppression) {
                    swprintf(text, 80, L"%.0f px in size, %.0f%% removed", s.reading->tremorRms, *s.reading->suppression);
                } else {
                    swprintf(text, 80, L"%.0f px in size, not being removed", s.reading->tremorRms);
                }
                detail = text;
            }
        }
        setText(kHeadline, headline);
        setText(kDetail, detail);
        trace_view::show(item(kTrace), settings_.active() ? s.trail : std::vector<steady::TrailPoint>{}, dpi_ / 96.0);
    }

    void show() {
        ShowWindow(window_, SW_SHOWNORMAL);
        SetForegroundWindow(window_);
    }

    // Tray icon ---------------------------------------------------------------

    void addTrayIcon() {
        tray_.cbSize = sizeof tray_;
        tray_.hWnd = window_;
        tray_.uID = 1;
        tray_.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP | NIF_SHOWTIP;
        tray_.uCallbackMessage = kTrayMessage;
        tray_.hIcon = static_cast<HICON>(LoadImageW(GetModuleHandleW(nullptr), MAKEINTRESOURCEW(1), IMAGE_ICON,
                                                    GetSystemMetrics(SM_CXSMICON), GetSystemMetrics(SM_CYSMICON), LR_SHARED));
        setTip();
        Shell_NotifyIconW(NIM_ADD, &tray_);
        tray_.uVersion = NOTIFYICON_VERSION_4;
        Shell_NotifyIconW(NIM_SETVERSION, &tray_);
    }

    void setTip() { lstrcpynW(tray_.szTip, settings_.steadying ? L"SteadyHand is on" : L"SteadyHand is off", 128); }

    void updateTrayTip() {
        setTip();
        Shell_NotifyIconW(NIM_MODIFY, &tray_);
    }

    void notifyHidden() {
        if (toldAboutTray_) return;
        toldAboutTray_ = true;
        NOTIFYICONDATAW n = tray_;
        n.uFlags = NIF_INFO | NIF_SHOWTIP;
        lstrcpynW(n.szInfoTitle, L"SteadyHand is still running", 64);
        lstrcpynW(n.szInfo, L"Click its icon near the clock to open it again.", 256);
        Shell_NotifyIconW(NIM_MODIFY, &n);
    }

    void showTrayMenu(int x, int y) {
        const HMENU menu = CreatePopupMenu();
        AppendMenuW(menu, MF_STRING, kTrayShow, L"Open SteadyHand");
        AppendMenuW(menu, MF_STRING, kToggle, settings_.steadying ? L"Turn off" : L"Turn on");
        AppendMenuW(menu, MF_STRING, kAutoToggle, settings_.autoClick ? L"Turn auto-click off" : L"Turn auto-click on");
        AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
        AppendMenuW(menu, MF_STRING, kQuit, L"Quit");
        SetForegroundWindow(window_);  // otherwise the menu stays open when you click elsewhere
        TrackPopupMenu(menu, TPM_RIGHTBUTTON, x, y, 0, window_, nullptr);
        DestroyMenu(menu);
    }

    // Drawing -------------------------------------------------------------------

    void onErase(HDC dc) {
        RECT r;
        GetClientRect(window_, &r);
        FillRect(dc, &r, background_);
        const RECT panel{0, px(kPanelTop), r.right, px(kPanelBottom)};
        FillRect(dc, &panel, surface_);
    }

    LRESULT onStaticColor(HDC dc, int id) {
        const bool onPanel = id == kHeadline || id == kDetail;
        const bool quiet = id == kSteadinessHint || id == kAutoHint || id == kPracticeHint || id == kShortcuts;
        SetTextColor(dc, quiet ? theme::kMuted : theme::kInk);
        SetBkColor(dc, onPanel ? theme::kSurface : theme::kBackground);
        return reinterpret_cast<LRESULT>(onPanel ? surface_ : background_);
    }

    LRESULT onNotify(const NMHDR& n) {
        if (n.code != UINT(NM_CUSTOMDRAW)) return 0;
        const auto& d = reinterpret_cast<const NMCUSTOMDRAW&>(n);
        if (n.idFrom == kSteadiness) return drawSlider(d);
        if (d.dwDrawStage != CDDS_PREPAINT) return CDRF_DODEFAULT;
        drawButton(n.hwndFrom, int(n.idFrom), d);
        return CDRF_SKIPDEFAULT;
    }

    static void fillRound(HDC dc, const RECT& r, int radius, COLORREF fill, COLORREF behind, int outline = 0) {
        const HBRUSH back = CreateSolidBrush(behind);
        FillRect(dc, &r, back);
        DeleteObject(back);
        Gdiplus::Graphics g(dc);
        g.SetSmoothingMode(Gdiplus::SmoothingModeAntiAlias);
        const auto shape = [&](float inset, COLORREF color) {
            const float x = r.left + inset, y = r.top + inset;
            const float w = r.right - r.left - 2 * inset - 1, h = r.bottom - r.top - 2 * inset - 1;
            const float d = min(2.f * radius, min(w, h));
            Gdiplus::GraphicsPath p;
            p.AddArc(x, y, d, d, 180, 90);
            p.AddArc(x + w - d, y, d, d, 270, 90);
            p.AddArc(x + w - d, y + h - d, d, d, 0, 90);
            p.AddArc(x, y + h - d, d, d, 90, 90);
            p.CloseFigure();
            const Gdiplus::SolidBrush b(Gdiplus::Color(GetRValue(color), GetGValue(color), GetBValue(color)));
            g.FillPath(&b, &p);
        };
        if (outline) {  // keyboard focus ring with a gap inside it
            shape(0, theme::kInk);
            shape(float(outline), behind);
            shape(2.f * outline, fill);
        } else {
            shape(0, fill);
        }
    }

    void drawButton(HWND button, int id, const NMCUSTOMDRAW& d) {
        const bool hot = d.uItemState & (CDIS_HOT | CDIS_SELECTED);
        COLORREF fill = hot ? theme::kControlHover : theme::kControl, ink = theme::kInk;
        if (id == kToggle && !settings_.steadying) {
            fill = hot ? theme::kPrimaryHover : theme::kPrimary;
            ink = theme::kOnPrimary;
        } else if (id == kPractice + settings_.practice) {
            fill = settings_.practice == 0 ? theme::kInk : theme::kRaw;
            ink = settings_.practice == 0 ? theme::kBackground : theme::kOnRaw;
        } else if (id == kAuto + (settings_.autoClick ? autoChoice_ : 0)) {
            fill = settings_.autoClick ? theme::kPrimary : theme::kInk;
            ink = settings_.autoClick ? theme::kOnPrimary : theme::kBackground;
        }
        const bool showFocus = GetFocus() == button && !(SendMessageW(window_, WM_QUERYUISTATE, 0, 0) & UISF_HIDEFOCUS);
        fillRound(d.hdc, d.rc, px(8), fill, theme::kBackground, showFocus ? px(2) : 0);

        wchar_t text[64];
        GetWindowTextW(button, text, 64);
        const HGDIOBJ old = SelectObject(d.hdc, reinterpret_cast<HFONT>(SendMessageW(button, WM_GETFONT, 0, 0)));
        SetTextColor(d.hdc, ink);
        SetBkMode(d.hdc, TRANSPARENT);
        RECT r = d.rc;
        DrawTextW(d.hdc, text, -1, &r, DT_CENTER | DT_VCENTER | DT_SINGLELINE);
        SelectObject(d.hdc, old);
    }

    LRESULT drawSlider(const NMCUSTOMDRAW& d) {
        if (d.dwDrawStage == CDDS_PREPAINT) return CDRF_NOTIFYITEMDRAW;
        if (d.dwDrawStage != CDDS_ITEMPREPAINT) return CDRF_DODEFAULT;
        if (d.dwItemSpec == TBCD_CHANNEL) {
            RECT r = d.rc;
            const int middle = (r.top + r.bottom) / 2;
            r.top = middle - px(3);
            r.bottom = middle + px(3);
            fillRound(d.hdc, r, px(3), theme::kTrack, theme::kBackground);
            return CDRF_SKIPDEFAULT;
        }
        if (d.dwItemSpec == TBCD_THUMB) {
            fillRound(d.hdc, d.rc, px(6), GetFocus() == d.hdr.hwndFrom ? theme::kPrimary : theme::kInk, theme::kBackground);
            return CDRF_SKIPDEFAULT;
        }
        return CDRF_DODEFAULT;
    }

    HWND window_;
    PointerSettings settings_;
    /** The time the shortcut switches back on: an index into kAutoClickTimes, never 0. */
    int autoChoice_ = 2;
    std::wstring toggleKey_, autoKey_, quitKey_;
    UINT dpi_ = 96;
    HFONT font_ = nullptr, small_ = nullptr, bold_ = nullptr;
    HBRUSH background_ = CreateSolidBrush(theme::kBackground);
    HBRUSH surface_ = CreateSolidBrush(theme::kSurface);
    NOTIFYICONDATAW tray_{};
    bool toldAboutTray_ = false;
    const UINT taskbarCreated_ = RegisterWindowMessageW(L"TaskbarCreated");
    DwellRing ring_;
    PointerService service_;
};

std::unique_ptr<App> app;

LRESULT CALLBACK windowProc(HWND hwnd, UINT message, WPARAM w, LPARAM l) {
    return app ? app->handle(message, w, l) : DefWindowProcW(hwnd, message, w, l);
}

/** Windows 11 slows timers of hidden programs to save power, which would make the cursor lag. */
void keepFullSpeed() {
    PROCESS_POWER_THROTTLING_STATE s{};
    s.Version = PROCESS_POWER_THROTTLING_CURRENT_VERSION;
    s.ControlMask = PROCESS_POWER_THROTTLING_EXECUTION_SPEED | PROCESS_POWER_THROTTLING_IGNORE_TIMER_RESOLUTION;
    s.StateMask = 0;
    SetProcessInformation(GetCurrentProcess(), ProcessPowerThrottling, &s, sizeof s);
}

}  // namespace

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, PWSTR, int) {
    CreateMutexW(nullptr, FALSE, L"SteadyHandSingleInstance");
    if (GetLastError() == ERROR_ALREADY_EXISTS) {
        if (const HWND running = FindWindowW(kWindowClass, nullptr)) {
            AllowSetForegroundWindow(ASFW_ANY);
            PostMessageW(running, kShowMessage, 0, 0);
        }
        return 0;
    }
    keepFullSpeed();

    ULONG_PTR gdiplus;
    const Gdiplus::GdiplusStartupInput startup;
    Gdiplus::GdiplusStartup(&gdiplus, &startup, nullptr);
    const INITCOMMONCONTROLSEX controls{sizeof controls, ICC_BAR_CLASSES | ICC_STANDARD_CLASSES};
    InitCommonControlsEx(&controls);

    WNDCLASSW c{};
    c.lpfnWndProc = windowProc;
    c.hInstance = instance;
    c.hIcon = LoadIconW(instance, MAKEINTRESOURCEW(1));
    c.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    c.lpszClassName = kWindowClass;
    RegisterClassW(&c);

    constexpr DWORD kStyle = WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX | WS_CLIPCHILDREN;
    const HWND window = CreateWindowW(kWindowClass, L"SteadyHand", kStyle, CW_USEDEFAULT, CW_USEDEFAULT, 0, 0, nullptr,
                                      nullptr, instance, nullptr);
    if (!window) return 1;
    const UINT dpi = GetDpiForWindow(window);
    RECT r{0, 0, MulDiv(kWidth, dpi, 96), MulDiv(kHeight, dpi, 96)};
    AdjustWindowRectExForDpi(&r, kStyle, FALSE, 0, dpi);
    SetWindowPos(window, nullptr, 0, 0, r.right - r.left, r.bottom - r.top, SWP_NOMOVE | SWP_NOZORDER);
    const BOOL dark = TRUE;
    DwmSetWindowAttribute(window, 20 /* DWMWA_USE_IMMERSIVE_DARK_MODE */, &dark, sizeof dark);

    app = std::make_unique<App>(window);
    ShowWindow(window, SW_SHOWNORMAL);

    MSG msg;
    while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
        if (IsDialogMessageW(window, &msg)) continue;
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    app.reset();
    Gdiplus::GdiplusShutdown(gdiplus);
    return 0;
}
