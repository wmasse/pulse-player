# Reads what Spotify is playing from Windows and prints one JSON line whenever it changes.
# Commands on standard input: toggle, next, prev, "seek <seconds>", "vol <0..1>" (Spotify's own volume in Windows).
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Diagnostics;
namespace PP {
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator {}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int NotImpl1(); [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice dev); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionManager2 { int NotImpl1(); int NotImpl2(); [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator e); }
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionEnumerator { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, out IAudioSessionControl2 s); }
[Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl2 { int N0(); int N1(); int N2(); int N3(); int N4(); int N5(); int N6(); int N7(); int N8(); int N9(); int N10(); [PreserveSig] int GetProcessId(out uint pid); }
[Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISimpleAudioVolume { [PreserveSig] int SetMasterVolume(float v, ref Guid ctx); [PreserveSig] int GetMasterVolume(out float v); }
public static class Vol {
  static void Each(Action<ISimpleAudioVolume> f) {
    var en = (IMMDeviceEnumerator)(new MMDeviceEnumerator()); IMMDevice dev; en.GetDefaultAudioEndpoint(0, 1, out dev);
    Guid iid = typeof(IAudioSessionManager2).GUID; object o; dev.Activate(ref iid, 23, IntPtr.Zero, out o);
    IAudioSessionEnumerator se; ((IAudioSessionManager2)o).GetSessionEnumerator(out se); int n; se.GetCount(out n);
    for (int i = 0; i < n; i++) { IAudioSessionControl2 c; se.GetSession(i, out c); uint pid; c.GetProcessId(out pid);
      try { if (Process.GetProcessById((int)pid).ProcessName.ToLower().Contains("spotify")) f((ISimpleAudioVolume)c); } catch {} }
  }
  public static float Get() { float r = -1; try { Each(v => { float x; v.GetMasterVolume(out x); if (x > r) r = x; }); } catch {} return r; }
  public static void Set(float level) { Guid g = Guid.Empty; try { Each(v => v.SetMasterVolume(Math.Max(0, Math.Min(1, level)), ref g)); } catch {} }
}}
'@
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Wait-WinRt($op, $type) {
    $task = $asTaskGeneric.MakeGenericMethod($type).Invoke($null, @($op))
    $task.Wait(4000) | Out-Null
    $task.Result
}
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$mgrType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]
$mgr = Wait-WinRt ($mgrType::RequestAsync()) $mgrType

function Get-Session {
    $mgr.GetSessions() | Where-Object { $_.SourceAppUserModelId -match 'Spotify' } | Select-Object -First 1
}
$asStream = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [type[]]@([Windows.Storage.Streams.IInputStream]))
function Get-Thumb($props) {
    if (-not $props.Thumbnail) { return '' }
    $stream = Wait-WinRt ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
    if (-not $stream) { return '' }
    $net = $asStream.Invoke($null, @($stream))
    $ms = New-Object System.IO.MemoryStream
    $net.CopyTo($ms)
    $bytes = $ms.ToArray()
    if ($bytes.Length -lt 4 -or $bytes.Length -gt 4000000) { return '' }
    $mime = 'image/jpeg'; if ($bytes[0] -eq 137) { $mime = 'image/png' }
    'data:' + $mime + ';base64,' + [Convert]::ToBase64String($bytes)
}

$lastKey = ''; $lastState = ''; $tick = 0; $recheck = 0; $lastThumb = $null
$stdin = New-Object System.IO.StreamReader([Console]::OpenStandardInput())
$line = $stdin.ReadLineAsync()
while ($true) {
    while ($line.IsCompleted) {
        $cmd = $line.Result
        if ($null -eq $cmd) { exit }
        if ($cmd -like 'vol *') { [PP.Vol]::Set([single]$cmd.Substring(4)) }
        else {
            $s = Get-Session
            if ($s) {
                if ($cmd -eq 'toggle') { $null = $s.TryTogglePlayPauseAsync() }
                elseif ($cmd -eq 'next') { $null = $s.TrySkipNextAsync() }
                elseif ($cmd -eq 'prev') { $null = $s.TrySkipPreviousAsync() }
                elseif ($cmd -like 'seek *') { $null = $s.TryChangePlaybackPositionAsync([int64]([double]$cmd.Substring(5) * 10000000)) }
            }
            $tick = 16   # look at Spotify again in a moment so the screen catches up
        }
        $line = $stdin.ReadLineAsync()
    }
    if ($tick % 20 -eq 0) {
        $s = Get-Session
        if (-not $s) {
            if ($lastState -ne 'none') { '{"found":false}'; $lastState = 'none'; $lastKey = '' }
        } else {
            $props = Wait-WinRt ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
            $tl = $s.GetTimelineProperties()
            $playing = $s.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing'
            $pos = $tl.Position.TotalSeconds
            if ($playing) { $pos += ([DateTimeOffset]::Now - $tl.LastUpdatedTime).TotalSeconds }
            $key = "$($props.Title)|$($props.Artist)"
            $vol = [math]::Round([PP.Vol]::Get(), 2)
            $o = [ordered]@{ found = $true; title = "$($props.Title)"; artist = "$($props.Artist)"; album = "$($props.AlbumTitle)"; playing = $playing
                pos = [math]::Round([math]::Max(0, $pos), 1); dur = [math]::Round($tl.EndTime.TotalSeconds, 1); vol = $vol }
            $force = $false
            if ($key -ne $lastKey) { $lastKey = $key; $recheck = 3; $lastThumb = $null }
            # Spotify can hand over the cover a moment after the title, so look again for a few seconds
            if ($recheck -gt 0) { $recheck--; $th = Get-Thumb $props; if ($th -ne $lastThumb) { $o.thumb = $th; $lastThumb = $th; $force = $true } }
            $state = "$key|$playing|$([math]::Round($pos))|$vol"
            if ($state -ne $lastState -or $force) { ($o | ConvertTo-Json -Compress); $lastState = $state }
        }
    }
    $tick++
    Start-Sleep -Milliseconds 50
}
