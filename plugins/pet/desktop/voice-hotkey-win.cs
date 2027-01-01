using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;

public static class VoiceHotkey {
    [StructLayout(LayoutKind.Sequential)]
    struct RawInputDevice { public ushort UsagePage, Usage; public uint Flags; public IntPtr Target; }
    [StructLayout(LayoutKind.Sequential)]
    struct RawInputHeader { public uint Type, Size; public IntPtr Device, WParam; }
    [StructLayout(LayoutKind.Sequential)]
    struct RawKeyboard { public ushort MakeCode, Flags, Reserved, VKey; public uint Message, ExtraInformation; }
    [StructLayout(LayoutKind.Sequential)]
    struct RawInput { public RawInputHeader Header; public RawKeyboard Keyboard; }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool RegisterRawInputDevices(RawInputDevice[] devices, uint count, uint size);
    [DllImport("user32.dll")]
    private static extern uint GetRawInputData(IntPtr hRawInput, uint command, IntPtr data, ref uint size, uint headerSize);
    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int vKey);

    const uint RID_INPUT = 0x10000003;
    const uint RIDEV_INPUTSINK = 0x00000100;
    static bool wasDown;

    static void Update(bool down) {
        if (down == wasDown) return;
        wasDown = down;
        Console.Out.WriteLine(down ? "down" : "up");
        Console.Out.Flush();
    }

    sealed class Sink : NativeWindow {
        protected override void WndProc(ref Message message) {
            if (message.Msg == 0x00FF) Read(message.LParam);
            base.WndProc(ref message);
        }
        static void Read(IntPtr handle) {
            uint size = 0;
            uint header = (uint)Marshal.SizeOf(typeof(RawInputHeader));
            if (GetRawInputData(handle, RID_INPUT, IntPtr.Zero, ref size, header) != 0 || size == 0) return;
            IntPtr buffer = Marshal.AllocHGlobal((int)size);
            try {
                uint got = GetRawInputData(handle, RID_INPUT, buffer, ref size, header);
                if (got == uint.MaxValue || got < Marshal.SizeOf(typeof(RawInput))) return;
                RawInput input = (RawInput)Marshal.PtrToStructure(buffer, typeof(RawInput));
                if (input.Header.Type != 1) return;
                RawKeyboard key = input.Keyboard;
                bool extended = (key.Flags & 0x02) != 0;
                bool leftAlt = !extended && key.MakeCode == 0x38 && (key.VKey == 0x12 || key.VKey == 0xA4);
                if (!leftAlt) return;
                Update((key.Flags & 0x01) == 0);
            } finally {
                Marshal.FreeHGlobal(buffer);
            }
        }
    }

    public static void Run() {
        // Two read-only observers: event-driven Raw Input (works while another
        // app has focus) and a fast GetAsyncKeyState fallback. Neither injects
        // or suppresses keyboard input.
        wasDown = (GetAsyncKeyState(0xA4) & 0x8000) != 0;
        var sink = new Sink();
        sink.CreateHandle(new CreateParams { Parent = (IntPtr)(-3) });
        var devices = new[] { new RawInputDevice { UsagePage = 1, Usage = 6, Flags = RIDEV_INPUTSINK, Target = sink.Handle } };
        if (!RegisterRawInputDevices(devices, 1, (uint)Marshal.SizeOf(typeof(RawInputDevice))))
            throw new InvalidOperationException("raw input registration failed");
        using (var timer = new Timer { Interval = 10 }) {
            timer.Tick += delegate { Update((GetAsyncKeyState(0xA4) & 0x8000) != 0); };
            timer.Start();
            Console.Out.WriteLine("ready");
            Console.Out.Flush();
            try { Application.Run(); }
            finally {
                timer.Stop();
                RegisterRawInputDevices(new[] { new RawInputDevice { UsagePage = 1, Usage = 6, Flags = 1, Target = IntPtr.Zero } }, 1, (uint)Marshal.SizeOf(typeof(RawInputDevice)));
                sink.DestroyHandle();
            }
        }
    }
}
