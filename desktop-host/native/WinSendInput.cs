// Native Win32 SendInput helper for PSP Wireless Pad (Stage 3)
// Optional faster alternative to win-sendinput.ps1.
// Compile with built-in Windows .NET Framework csc.exe (see build-native.bat).
// Protocol on stdin (UTF-8 lines):
//   DOWN <vk> <0|1>   (virtual-key decimal code, 1 = extended key flag)
//   UP <vk> <0|1>
//   RELEASE_ALL
//   PING
//   QUIT

using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

internal static class WinSendInputHelper
{
    private const uint INPUT_KEYBOARD = 1;
    private const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
    private const uint KEYEVENTF_KEYUP = 0x0002;
    private const uint KEYEVENTF_SCANCODE = 0x0008;
    private const uint MAPVK_VK_TO_VSC = 0;

    [StructLayout(LayoutKind.Sequential)]
    private struct INPUT
    {
        public uint type;
        public InputUnion U;
    }

    [StructLayout(LayoutKind.Explicit)]
    private struct InputUnion
    {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
        [FieldOffset(0)] public HARDWAREINPUT hi;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MOUSEINPUT
    {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct KEYBDINPUT
    {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct HARDWAREINPUT
    {
        public uint uMsg;
        public ushort wParamL;
        public ushort wParamH;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    [DllImport("user32.dll")]
    private static extern uint MapVirtualKey(uint uCode, uint uMapType);

    private struct KeyState
    {
        public ushort Vk;
        public bool Extended;
    }

    private static readonly Dictionary<int, KeyState> HeldKeys = new Dictionary<int, KeyState>();

    private static bool SendKey(ushort vk, bool extended, bool keyUp)
    {
        ushort scan = (ushort)MapVirtualKey(vk, MAPVK_VK_TO_VSC);
        uint flags = KEYEVENTF_SCANCODE;
        if (extended) flags |= KEYEVENTF_EXTENDEDKEY;
        if (keyUp) flags |= KEYEVENTF_KEYUP;

        INPUT[] inputs = new INPUT[1];
        inputs[0].type = INPUT_KEYBOARD;
        inputs[0].U.ki = new KEYBDINPUT
        {
            wVk = vk,
            wScan = scan,
            dwFlags = scan != 0 ? flags : (extended ? KEYEVENTF_EXTENDEDKEY : 0u) | (keyUp ? KEYEVENTF_KEYUP : 0u),
            time = 0,
            dwExtraInfo = IntPtr.Zero
        };

        uint sent = SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
        return sent == 1;
    }

    private static void ReleaseAll()
    {
        foreach (var entry in HeldKeys.Values)
        {
            SendKey(entry.Vk, entry.Extended, true);
        }
        HeldKeys.Clear();
    }

    public static void Main()
    {
        Console.WriteLine("READY");
        Console.Out.Flush();

        try
        {
            string line;
            while ((line = Console.ReadLine()) != null)
            {
                string trimmed = line.Trim();
                if (trimmed.Length == 0) continue;

                string[] parts = trimmed.Split(' ');
                string cmd = parts[0];

                if (cmd == "PING")
                {
                    Console.WriteLine("PONG");
                    Console.Out.Flush();
                    continue;
                }

                if (cmd == "RELEASE_ALL")
                {
                    ReleaseAll();
                    Console.WriteLine("OK RELEASE_ALL");
                    Console.Out.Flush();
                    continue;
                }

                if (cmd == "QUIT")
                {
                    ReleaseAll();
                    break;
                }

                if ((cmd == "DOWN" || cmd == "UP") && parts.Length >= 3)
                {
                    int vk;
                    if (!int.TryParse(parts[1], out vk) || vk < 1 || vk > 254)
                    {
                        Console.WriteLine("ERR INVALID_VK");
                        Console.Out.Flush();
                        continue;
                    }
                    bool extended = parts[2] == "1";
                    bool keyUp = cmd == "UP";

                    if (!keyUp)
                    {
                        if (HeldKeys.ContainsKey(vk))
                        {
                            Console.WriteLine("OK DUP");
                            Console.Out.Flush();
                            continue;
                        }
                        if (SendKey((ushort)vk, extended, false))
                        {
                            HeldKeys[vk] = new KeyState { Vk = (ushort)vk, Extended = extended };
                            Console.WriteLine("OK DOWN " + vk);
                        }
                        else
                        {
                            Console.WriteLine("ERR SENDINPUT " + Marshal.GetLastWin32Error());
                        }
                    }
                    else
                    {
                        HeldKeys.Remove(vk);
                        if (SendKey((ushort)vk, extended, true))
                        {
                            Console.WriteLine("OK UP " + vk);
                        }
                        else
                        {
                            Console.WriteLine("ERR SENDINPUT " + Marshal.GetLastWin32Error());
                        }
                    }
                    Console.Out.Flush();
                    continue;
                }

                Console.WriteLine("ERR UNKNOWN_CMD");
                Console.Out.Flush();
            }
        }
        finally
        {
            // Safety guarantee: release every held key if stdin closes or Node crashes
            ReleaseAll();
        }
    }
}
