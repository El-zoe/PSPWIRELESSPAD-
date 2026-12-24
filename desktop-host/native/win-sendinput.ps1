# Persistent Win32 SendInput helper for PSP Wireless Pad (Stage 3).
# Runs on Windows 10/11 using built-in PowerShell + .NET P/Invoke (no Admin or VS Build Tools required).
# Protocol on stdin (UTF-8 lines):
#   DOWN <vk> <0|1>
#   UP <vk> <0|1>
#   RELEASE_ALL
#   PING
#   QUIT

$ErrorActionPreference = 'Stop'

$source = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class PspWinSendInput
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

    private static readonly Dictionary<int, bool> HeldKeys = new Dictionary<int, bool>();

    public static int SendKey(ushort vk, bool extended, bool keyUp)
    {
        ushort scan = (ushort)MapVirtualKey(vk, MAPVK_VK_TO_VSC);
        uint flags = scan != 0 ? KEYEVENTF_SCANCODE : 0u;
        if (extended) flags |= KEYEVENTF_EXTENDEDKEY;
        if (keyUp) flags |= KEYEVENTF_KEYUP;

        INPUT[] inputs = new INPUT[1];
        inputs[0].type = INPUT_KEYBOARD;
        inputs[0].U.ki = new KEYBDINPUT
        {
            wVk = vk,
            wScan = scan,
            dwFlags = flags,
            time = 0,
            dwExtraInfo = IntPtr.Zero
        };

        uint sent = SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
        if (sent != 1)
        {
            return Marshal.GetLastWin32Error();
        }
        return 0;
    }

    public static string KeyDown(int vk, bool extended)
    {
        if (HeldKeys.ContainsKey(vk)) return "OK DUP";
        int err = SendKey((ushort)vk, extended, false);
        if (err != 0) return "ERR SENDINPUT " + err;
        HeldKeys[vk] = extended;
        return "OK DOWN " + vk;
    }

    public static string KeyUp(int vk, bool extended)
    {
        HeldKeys.Remove(vk);
        int err = SendKey((ushort)vk, extended, true);
        if (err != 0) return "ERR SENDINPUT " + err;
        return "OK UP " + vk;
    }

    public static void ReleaseAll()
    {
        foreach (var pair in HeldKeys)
        {
            SendKey((ushort)pair.Key, pair.Value, true);
        }
        HeldKeys.Clear();
    }
}
'@

Add-Type -TypeDefinition $source -Language CSharp

[Console]::Out.WriteLine('READY')
[Console]::Out.Flush()

try {
    while ($null -ne ($line = [Console]::In.ReadLine())) {
        $trimmed = $line.Trim()
        if ($trimmed.Length -eq 0) { continue }

        $parts = $trimmed.Split(' ')
        $cmd = $parts[0]

        if ($cmd -eq 'PING') {
            [Console]::Out.WriteLine('PONG')
            [Console]::Out.Flush()
            continue
        }

        if ($cmd -eq 'RELEASE_ALL') {
            [PspWinSendInput]::ReleaseAll()
            [Console]::Out.WriteLine('OK RELEASE_ALL')
            [Console]::Out.Flush()
            continue
        }

        if ($cmd -eq 'QUIT') {
            [PspWinSendInput]::ReleaseAll()
            break
        }

        if (($cmd -eq 'DOWN' -or $cmd -eq 'UP') -and $parts.Length -ge 3) {
            [int]$vk = 0
            if (-not [int]::TryParse($parts[1], [ref]$vk) -or $vk -lt 1 -or $vk -gt 254) {
                [Console]::Out.WriteLine('ERR INVALID_VK')
                [Console]::Out.Flush()
                continue
            }
            $extended = ($parts[2] -eq '1')
            if ($cmd -eq 'DOWN') {
                $resp = [PspWinSendInput]::KeyDown($vk, $extended)
            } else {
                $resp = [PspWinSendInput]::KeyUp($vk, $extended)
            }
            [Console]::Out.WriteLine($resp)
            [Console]::Out.Flush()
            continue
        }

        [Console]::Out.WriteLine('ERR UNKNOWN_CMD')
        [Console]::Out.Flush()
    }
} finally {
    # Safety guarantee: release every held key if stdin closes or Node exits unexpectedly
    [PspWinSendInput]::ReleaseAll()
}
