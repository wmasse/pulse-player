# Reads what Spotify is playing from Windows and prints one JSON line whenever it changes.
# Accepts "toggle", "next" or "prev" on standard input to control playback.
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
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
    $all = $mgr.GetSessions()
    $sp = $all | Where-Object { $_.SourceAppUserModelId -match 'Spotify' } | Select-Object -First 1
    if ($sp) { return $sp }
    return $null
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
    if ($line.IsCompleted) {
        $cmd = $line.Result
        if ($null -eq $cmd) { break }
        $s = Get-Session
        if ($s) {
            if ($cmd -eq 'toggle') { $null = $s.TryTogglePlayPauseAsync() }
            elseif ($cmd -eq 'next') { $null = $s.TrySkipNextAsync() }
            elseif ($cmd -eq 'prev') { $null = $s.TrySkipPreviousAsync() }
        }
        $tick = 0
        Start-Sleep -Milliseconds 150
        $line = $stdin.ReadLineAsync()
    }
    if ($tick % 4 -eq 0) {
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
            $o = [ordered]@{ found = $true; title = "$($props.Title)"; artist = "$($props.Artist)"; album = "$($props.AlbumTitle)"; playing = $playing
                pos = [math]::Round([math]::Max(0, $pos), 1); dur = [math]::Round($tl.EndTime.TotalSeconds, 1) }
            $force = $false
            if ($key -ne $lastKey) { $lastKey = $key; $recheck = 3; $lastThumb = $null }
            # Spotify can hand over the cover a moment after the title, so look again for a few seconds
            if ($recheck -gt 0) { $recheck--; $th = Get-Thumb $props; if ($th -ne $lastThumb) { $o.thumb = $th; $lastThumb = $th; $force = $true } }
            $state = "$key|$playing|$([math]::Round($pos))"
            if ($state -ne $lastState -or $force) { ($o | ConvertTo-Json -Compress); $lastState = $state }
        }
    }
    $tick++
    Start-Sleep -Milliseconds 250
}
