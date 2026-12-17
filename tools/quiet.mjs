// 测试开始前运行一次（playwright.config.mjs 的 globalSetup）：把本次测试放到后台优先级，不和前台程序（如游戏）抢 CPU。
// 只降低 Node 的优先级不够：Edge 会把自己的渲染进程改回“标准”、GPU 进程改成“高于标准”。
// 所以用 Windows 的作业对象（job object）：作业里的进程，以及它们之后启动的全部子进程，优先级固定为“空闲”，自己改不回去。
// 最后一个进程退出后作业自动消失，不用清理。其他系统上什么也不做。
import { execFileSync } from 'node:child_process';

const SCRIPT = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class Quiet {
  [StructLayout(LayoutKind.Sequential)]
  struct Limits { // JOBOBJECT_BASIC_LIMIT_INFORMATION
    public long ProcessTime, JobTime; public uint Flags; public UIntPtr MinWorkingSet, MaxWorkingSet;
    public uint ActiveProcesses; public UIntPtr Affinity; public uint PriorityClass, SchedulingClass;
  }
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateJobObjectW(IntPtr security, IntPtr name);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int kind, ref Limits info, int size);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  static void Check(bool ok) { if (!ok) throw new Win32Exception(Marshal.GetLastWin32Error()); }
  public static void Apply(int pid) {
    IntPtr job = CreateJobObjectW(IntPtr.Zero, IntPtr.Zero);
    Check(job != IntPtr.Zero);
    Limits limits = new Limits { Flags = 0x20, PriorityClass = 0x40 }; // JOB_OBJECT_LIMIT_PRIORITY_CLASS，IDLE_PRIORITY_CLASS
    Check(SetInformationJobObject(job, 2, ref limits, Marshal.SizeOf(typeof(Limits)))); // 2 = JobObjectBasicLimitInformation
    IntPtr process = OpenProcess(0x0101, false, pid); // PROCESS_SET_QUOTA | PROCESS_TERMINATE，AssignProcessToJobObject 要求的权限
    Check(process != IntPtr.Zero);
    Check(AssignProcessToJobObject(job, process));
  }
}
'@
[Quiet]::Apply(${process.pid})
`;

export default function quiet() {
  if (process.platform !== 'win32') return;
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')], {
    timeout: 30_000,
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}
