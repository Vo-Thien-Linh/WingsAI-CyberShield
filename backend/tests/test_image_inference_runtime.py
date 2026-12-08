"""Exercise the real image decoding/inference pipeline with bounded model and network adapters."""
import io
from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
import torch
from PIL import Image
from app.image_moderation import inference as mod

pytestmark = pytest.mark.unit
_original_runtime = mod._runtime


def png_bytes():
    output = io.BytesIO()
    Image.new('RGB', (16, 16), (20, 40, 60)).save(output, format='PNG')
    return output.getvalue()


@pytest.fixture(autouse=True)
def reset_cache():
    _original_runtime.cache_clear()
    yield
    _original_runtime.cache_clear()


@pytest.mark.parametrize('url', ['http://res.cloudinary.com/a.png', 'https://evil.test/a', 'https://cloudinary.com.evil.test/a', '/relative.png', 'https://res.cloudinary.com@evil.test/a'])
def test_image_url_host_boundary(url):
    with pytest.raises(mod.ImageModerationFailure, match='host is not allowed'):
        mod._fetch_image(url)


def test_image_download_decodes_bytes_and_enforces_size(monkeypatch):
    monkeypatch.setattr(mod.socket, 'getaddrinfo', Mock(return_value=[]))
    @contextmanager
    def response(_request, **_options):
        yield io.BytesIO(png_bytes())
    monkeypatch.setattr(mod.urllib.request, 'urlopen', response)
    assert mod._fetch_image('https://res.cloudinary.com/test.png').size == (16, 16)
    with pytest.raises(mod.ImageModerationFailure, match='too large'):
        mod._fetch_image('https://res.cloudinary.com/test.png', max_bytes=2)
    @contextmanager
    def invalid(_request, **_options):
        yield io.BytesIO(b'invalid image')
    monkeypatch.setattr(mod.urllib.request, 'urlopen', invalid)
    with pytest.raises(mod.ImageModerationFailure, match='cannot be decoded'):
        mod._fetch_image('https://cloudinary.com/test.png')


def test_dns_failure_is_a_typed_moderation_failure(monkeypatch):
    monkeypatch.setattr(mod.socket, 'getaddrinfo', Mock(side_effect=OSError('dns')))
    with pytest.raises(mod.ImageModerationFailure, match='cannot be resolved'):
        mod._fetch_image('https://res.cloudinary.com/test.png')


def test_runtime_builds_classifier_and_caches_weights(monkeypatch, tmp_path):
    config = {'labels': ['safe','nsfw','violence'], 'weights_file': 'weights.pt', 'preprocess': {'resize_shorter_side': 32,'center_crop':16},'mean':[0.5]*3,'std':[0.5]*3}
    monkeypatch.setattr(mod, '_load_config', lambda: config)
    monkeypatch.setattr(mod, 'MODEL_DIR', tmp_path)
    (tmp_path/'weights.pt').write_bytes(b'model-adapter')
    model = Mock(classifier=[torch.nn.Identity(), torch.nn.Linear(4, 3)])
    monkeypatch.setattr(mod.models,'efficientnet_b1',Mock(return_value=model))
    load = Mock(return_value={'state_dict':{'test':torch.tensor([1.])}})
    monkeypatch.setattr(torch,'load',load)
    runtime = mod._runtime()
    assert runtime is mod._runtime()
    assert runtime[2] == config['labels']
    assert runtime[1](Image.new('RGB',(32,32))).shape == (3,16,16)
    model.eval.assert_called_once()
    model.load_state_dict.assert_called_once()
    load.assert_called_once_with(tmp_path/'weights.pt', map_location='cpu', weights_only=True)
    assert mod.get_image_model_status()['loaded'] is True


@pytest.mark.parametrize('labels',[None,[],['safe'],['safe','safe','violence'],['safe','nsfw','other']])
def test_invalid_model_labels_fail_closed(monkeypatch, labels):
    monkeypatch.setattr(mod,'_load_config',lambda:{'labels':labels})
    with pytest.raises(mod.ImageModerationFailure,match='unexpected model labels'):
        mod._runtime()


def test_inference_uses_real_rgb_decode_and_softmax(monkeypatch):
    model=Mock(return_value=torch.tensor([[3.,1.,0.]]))
    preprocess=Mock(return_value=torch.zeros(3,16,16))
    monkeypatch.setattr(mod,'_runtime',lambda:(model,preprocess,['safe','nsfw','violence']))
    result=mod.infer_image_bytes(png_bytes())
    assert result['scores']['safe'] == pytest.approx(0.8437947)
    assert sum(result['scores'].values()) == pytest.approx(1)
    assert preprocess.call_args.args[0].mode == 'RGB'
    monkeypatch.setattr(mod,'_fetch_image',lambda _url:Image.new('RGB',(16,16)))
    assert mod.infer_image('https://res.cloudinary.com/a.png') == result


@pytest.mark.parametrize('logits',[[float('nan'),0,1],[float('inf'),0,1]])
def test_nonfinite_inference_scores_fail_closed(monkeypatch,logits):
    monkeypatch.setattr(mod,'_runtime',lambda:(lambda _tensor:torch.tensor([logits]),lambda _image:torch.zeros(3,16,16),['safe','nsfw','violence']))
    with pytest.raises(mod.ImageModerationFailure,match='invalid model probabilities'):
        mod.infer_image_bytes(png_bytes())


def test_decode_and_adapter_exceptions_have_stable_error_contracts(monkeypatch):
    with pytest.raises(mod.ImageModerationFailure,match='cannot be decoded'):
        mod.infer_image_bytes(b'broken')
    monkeypatch.setattr(mod,'_fetch_image',Mock(side_effect=RuntimeError('connection lost')))
    with pytest.raises(mod.ImageModerationFailure,match='image moderation failed'):
        mod.infer_image('https://res.cloudinary.com/a.png')
    monkeypatch.setattr(mod,'_fetch_image',Mock(side_effect=mod.ImageModerationFailure('policy error')))
    with pytest.raises(mod.ImageModerationFailure,match='policy error'):
        mod.infer_image('https://res.cloudinary.com/a.png')


def test_status_handles_missing_dependencies_config_and_weights(monkeypatch,tmp_path):
    monkeypatch.setattr(mod,'CONFIG_PATH',tmp_path/'config.json')
    assert mod._resolve_weights_path() is None
    assert mod.get_image_model_status()['loaded'] is False
    (tmp_path/'config.json').write_text('{}')
    assert mod._resolve_weights_path() is None
    (tmp_path/'config.json').write_text('{"weights_file":"a.pt"}')
    monkeypatch.setattr(mod,'MODEL_DIR',tmp_path)
    assert mod._resolve_weights_path() is None
    (tmp_path/'a.pt').touch()
    assert mod._resolve_weights_path() == tmp_path/'a.pt'
    assert mod.get_image_model_status()['loaded'] is False
    monkeypatch.setattr(mod,'torch',None)
    assert mod.get_image_model_status()['mode'] == 'unavailable'
    with pytest.raises(mod.ImageModerationFailure,match='dependencies unavailable'):
        mod._runtime()
