/**
 * Created by Henrik Peinar on 01/04/16
 */

'use strict';

function Building(board, id, x, y, dontPlace, disabled, restriction) {
    this.board = board;
    this.R = board.R;
    this.type = id;
    this.typeGroup = id.split('-').pop();
    this.data = data.buildings[id];
    this.placed = false;
    this.restriction = restriction || 'buildable';
    this.disabled = disabled;

    if (!this.data) {
        console.log('Unable to add building, using placeholder ', id);
        id = 'placeholder';
        this.data = data.buildings[id];
    }

    // Nossa Fazenda: o desenho pode ser maior que a "pegada" (sprites completos, com telhado/torre)
    this.artW = this.data.artW || this.data.width;
    this.artH = this.data.artH || this.data.height;
    this.artDx = this.data.artDx || 0;
    this.artDy = this.data.artDy || 0;

    this.sprite = this.R.use(id);

    this.sprite.attr({
        width: this.artW,
        height: this.artH,
        'data-custom-type': 'building'
    });

    this.deleted = false;
    this.uuid = Board.generateGUID();

    // âncora lógica = canto superior esquerdo da PEGADA (colisão, dados, destaque e arraste)
    this.x = +x || 0;
    this.y = +y || 0;
    this.syncSprite();

    if (x && y) {
        this.placed = !dontPlace;
    }

    if (!this.disabled) {
        this.drawHighlight();
        this.addEvents();
    }

    if (!this.placed) {
        this.pickUp();
    }
    return this;
}

/** posiciona o desenho a partir da âncora lógica (aplicando o deslocamento do sprite completo) */
Building.prototype.syncSprite = function syncSprite() {
    if (!this.sprite) { return; }
    this.sprite.attr({
        x: this.x + this.artDx,
        y: this.y + this.artDy
    });
};

/**
 * As we are using <use> and it doesn't have return correct BBox, we need our own function
 * (retorna a PEGADA, não o desenho inteiro: é o que vale para colisão/restrição)
 */
Building.prototype.getBBox = function getBBox() {
    return {
        x: this.x,
        y: this.y,
        width: +this.data.width,
        height: +this.data.height
    };
};

Building.prototype.addEvents = function addEvents() {
    this.sprite.hover(this.mouseover, this.mouseout, this, this);
    this.sprite.mousedown(this.mousedown.bind(this));
};


Building.prototype.putDown = function putDown() {
    this.placed = true;
    this.sprite.attr({
        pointerEvents: 'all',
        opacity: 1
    });
    

    this.hidehighlight();
};

Building.prototype.pickUp = function pickUp() {
    if(this.tooltip){
        this.board.hideBuildingTooltip(this);
    }
    this.placed = false;
    this.sprite.attr({
        // pointerEvents: 'none',
        opacity: .7
    });
    
};

Building.prototype.drawHighlight = function drawHighlight() {
    if (this.data.highlight) {
        this.highlight = this.R.path(this.data.highlight.path.join(''));
        this.highlight.attr({
            stroke: (this.data.highlight.color || '#006600'),
            strokeWidth: 2,
            opacity: 0,
            fill: (this.data.highlight.color || '#006600'),
            pointerEvents: 'none'
        });
    }
};

Building.prototype.move = function move(pos) {
    this.x = pos.x;
    this.y = pos.y;
    this.syncSprite();

    this.moveHighlight();
};

Building.prototype.moveHighlight = function moveHighlight(noFill) {    
    if (this.highlight) {
        var highlightX = this.x - (this.data.highlight.width / 2 - (this.data.width / 2));
        var highlightY = this.y - (this.data.highlight.height / 2 - (this.data.height / 2));
        this.highlight.transform('T'+ highlightX +','+ highlightY);
        this.highlight.attr({
            fill: (noFill ? 'none' : (this.data.highlight.color || '#006600')),
            opacity: .5,
            "fill-opacity": .75
        });
    }
};

Building.prototype.mouseover = function mouseover(e) {

    if (this.placed) {
        this.board.showBuildingTooltip(this);
    }
    this.moveHighlight();
};

Building.prototype.mouseout = function mouseout(e) {
    if (Boolean(this.tooltip)) {
        this.board.hideBuildingTooltip(this);
    }

    this.hidehighlight();
};

Building.prototype.hidehighlight = function () {
  if (this.highlight) {
    if (this.board.keepHighlights.indexOf(this.typeGroup) === -1) {
      this.highlight.attr({
        opacity: 0,
        fill: 'none'
      });
    }
  }
}

Building.prototype.mousedown = function mouseodwn(e) {
    var building = this;
    if (Boolean(this.tooltip)) {
        this.board.hideBuildingTooltip(this);
    }
    if (this.placed) {
        // nasty timeout but is needed to stop clicking issue
        setTimeout(function () {
            if (!building.deleted) {
                building.pickUp();
                building.board.placeBuilding.call(building.board, null, building.restriction, building);
            }
        }, 100)
    }
};

Building.prototype.remove = function remove() {
    this.sprite.remove();
    this.deleted = true;
    if (this.highlight) {
        this.highlight.remove();
    }
};

Building.prototype.convertToData = function convertToData() {
    var converted = {
        id: this.uuid,
        type: this.type,
        x: +this.x,
        y: +this.y
    };
    if (this.restriction && this.restriction !== 'buildable') {
        converted.restriction = this.restriction;
    }
    return converted;
};
